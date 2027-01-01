import http from 'node:http';
import { loadConfig } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';

let server = null;
let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.info(`[server] Received ${signal}. Starting graceful shutdown...`);

  const forceTimer = setTimeout(() => {
    console.error('[server] Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.info('[server] HTTP server closed.');
    }
    await disconnectDB();
    console.info('[server] Shutdown complete.');
    process.exit(exitCode);
  } catch (err) {
    console.error(`[server] Error during shutdown: ${err?.message || 'Unknown error'}`);
    process.exit(1);
  }
}

async function startServer() {
  let config;
  try {
    config = loadConfig({ requireDatabase: true });
  } catch (err) {
    console.error(`[config] Configuration validation failed: ${err.message}`);
    process.exit(1);
  }

  try {
    const db = await connectDB(config.mongoUri);
    if (config.isProduction) {
      const hello = await db.connection.db.command({ hello: 1 });
      if (!hello.logicalSessionTimeoutMinutes || !(hello.setName || hello.msg === 'isdbgrid')) {
        throw new Error('Production requires a replica set or sharded cluster with sessions.');
      }
    }
  } catch (err) {
    console.error(`[db] Initial MongoDB connection failed: ${err?.name || 'Unknown error'}`);
    process.exit(1);
  }

  const app = createApp(config);
  server = http.createServer(app);

  server.listen(config.port, () => {
    console.info(
      `[server] Smart Procurement API running on port ${config.port} (${config.nodeEnv}) at ${config.apiPrefix}`
    );
  });

  server.on('error', (err) => {
    console.error(`[server] HTTP server error: ${err?.message || 'Unknown error'}`);
    process.exit(1);
  });

  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('SIGTERM', () => shutdown('SIGTERM', 0));

  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled promise rejection:', reason?.message || reason);
    shutdown('unhandledRejection', 1);
  });

  process.on('uncaughtException', (err) => {
    console.error('[server] Uncaught exception:', err?.message || err);
    shutdown('uncaughtException', 1);
  });
}

startServer();
