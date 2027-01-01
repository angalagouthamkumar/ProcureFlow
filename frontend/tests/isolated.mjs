import { spawn, execFileSync } from 'node:child_process'
import { createServer as netServer } from 'node:net'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { chromium, firefox, webkit } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const mongoose = createRequire(new URL('../../backend/package.json', import.meta.url))('mongoose')
async function port() {
  const s = netServer().listen(0, '127.0.0.1')
  await once(s, 'listening')
  const n = s.address().port
  s.close()
  return n
}
export async function isolated(run) {
  const db = await port(),
    front = await port(),
    base = 'http://127.0.0.1:' + front,
    dir = mkdtempSync(join(tmpdir(), 'procureflow-'))
  const mongo = spawn(
    'mongod',
    [
      '--replSet',
      'rs0',
      '--port',
      String(db),
      '--bind_ip',
      '127.0.0.1',
      '--dbpath',
      dir,
      '--logpath',
      join(dir, 'mongo.log'),
    ],
    { stdio: 'ignore' },
  )
  let api, vite, browser
  try {
    const host = '127.0.0.1:' + db
    const client = new mongoose.mongo.MongoClient('mongodb://' + host + '/?directConnection=true', {
      serverSelectionTimeoutMS: 10000,
    })
    try {
      await client.connect()
      await client.db('admin').command({
        replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host }] },
      })
    } finally {
      await client.close()
    }
    const password = 'Aa!9' + randomBytes(16).toString('hex')
    Object.assign(process.env, {
      NODE_ENV: 'test',
      MONGO_URI: 'mongodb://' + host + '/isolated_ui?replicaSet=rs0',
      JWT_SECRET: randomBytes(48).toString('hex'),
      CLIENT_URL: base,
      SEED_ADMIN_EMAIL: 'admin@smartprocure.local',
      SEED_ADMIN_PASSWORD: password,
      SEED_DEFAULT_USER_PASSWORD: password,
      ALLOW_DEV_SEED: 'true',
      SEED_INCLUDE_WORKFLOWS: 'false',
      BCRYPT_SALT_ROUNDS: '4',
      AUTH_RATE_LIMIT_MAX_REQUESTS: '100',
      RATE_LIMIT_MAX_REQUESTS: '5000',
    })
    await mongoose.connect(process.env.MONGO_URI)
    execFileSync(process.execPath, ['scripts/seed.js'], {
      cwd: '../backend',
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    await mongoose.connection.db.collection('budgets').updateMany(
      {},
      {
        $set: {
          startDate: new Date(Date.now() - 86400000),
          endDate: new Date(Date.now() + 365 * 86400000),
        },
      },
    )
    const { createApp } = await import('../../backend/app.js')
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
    api = createApp().listen(0, '127.0.0.1')
    await once(api, 'listening')
    const origin = 'http://127.0.0.1:' + api.address().port
    process.env.VITE_API_BASE_URL = origin + '/api/v1'
    process.env.VITE_PUBLIC_REGISTRATION = 'false'
    vite = await createServer({
      server: { host: '127.0.0.1', port: front, strictPort: true, watch: null },
      logLevel: 'error',
    })
    await vite.listen()
    const engine = process.env.E2E_BROWSER || 'chrome'
    browser =
      engine === 'chrome'
        ? await chromium.launch({ channel: 'chrome', headless: true })
        : await { firefox, webkit }[engine].launch({ headless: true })
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
    })
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => {
      console.log(e.message)
      errors.push(e.message)
    })
    page.on('console', (msg) => {
      if (
        ['warning', 'error'].includes(msg.type()) &&
        !msg.text().includes('Failed to load resource')
      )
        console.log(msg.text().slice(0, 230))
    })
    page.on('response', (r) => {
      if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname)
    })
    try {
      await run({ page, base, password, origin })
      if (errors.length) throw Error('Browser runtime errors')
    } catch (e) {
      console.log(page.url(), (await page.locator('body').innerText()).slice(-650))
      throw e
    }
  } finally {
    await browser?.close()
    await vite?.close()
    api?.close()
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === 'isolated_ui') {
      const { removeUploadedFileSafe } =
        await import('../../backend/middleware/uploadMiddleware.js')
      for (const doc of await mongoose.connection.db
        .collection('quotations')
        .find({ documentPath: { $type: 'string' } })
        .toArray())
        removeUploadedFileSafe(doc.documentPath)
    }
    await mongoose.disconnect()
    if (mongo.exitCode === null && mongo.pid) {
      mongo.kill()
      await once(mongo, 'exit')
    }
    rmSync(dir, { recursive: true, force: true })
  }
}
