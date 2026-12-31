import { useState, useRef } from 'react'
import toast from 'react-hot-toast'
import api, { token } from '../services/api'
import { refresh } from '../redux/store'
export default function useSave() {
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    lock = useRef(false),
    last = useRef({})
  async function save(build, done) {
    if (lock.current) return
    const current = token()
    lock.current = true
    wait(true)
    fail('')
    try {
      const { url, method = 'post', data, keyed, execute } = build()
      let headers
      if (keyed) {
        const signature = JSON.stringify([url, data])
        if (last.current.signature !== signature) last.current = { signature, key: crypto.randomUUID() }
        headers = { 'Idempotency-Key': last.current.key }
      }
      const response = execute ? await execute() : await api.request({ url, method, data, headers })
      if (current !== token() && !execute) return
      last.current = {}
      toast.success(response?.message || 'Saved successfully.', { id: 'saved' })
      done?.(response?.data)
      refresh()
    } catch (e) {
      fail(e.message)
      toast.error(e.message)
    } finally {
      wait(false)
      lock.current = false
    }
  }
  return { busy, error, save }
}
