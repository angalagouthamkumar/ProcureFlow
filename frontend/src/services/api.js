import axios from 'axios'
import toast from 'react-hot-toast'
const key = 'procureflow.session'
export const token = () => sessionStorage.getItem(key)
export const saveToken = (value) =>
  value ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key)
const api = axios.create({
  baseURL:
    import.meta.env.VITE_API_BASE_URL ||
    (import.meta.env.PROD ? '/api/v1' : 'http://localhost:5001/api/v1'),
  timeout: 20000,
})
api.interceptors.request.use((c) => {
  if (token() && !['auth/login', 'auth/register'].includes(c.url))
    c.headers.Authorization = 'Bearer ' + token()
  return c
})
api.interceptors.response.use(
  (r) => r.data,
  async (e) => {
    let body = e.response?.data
    if (body instanceof Blob)
      try {
        body = JSON.parse(await body.text())
      } catch {
        body = null
      }
    const status = e.response?.status
    if (
      token() &&
      e.config?.headers?.Authorization === 'Bearer ' + token() &&
      ((status === 401 && body?.code !== 'INVALID_CURRENT_PASSWORD') ||
        body?.code === 'ACCOUNT_INACTIVE')
    )
      window.dispatchEvent(new Event('session-ended'))
    const details = body?.errors
      ?.map((x) => [x.field, x.message].filter(Boolean).join(' — '))
      .join(' ')
    const message =
      [body?.message, details].filter(Boolean).join(' ') ||
      (e.code === 'ECONNABORTED'
        ? 'The server took too long. Try again.'
        : status
          ? 'Request failed (' + status + '). Please retry.'
          : 'Could not reach the procurement server. Check your connection.')
    throw Object.assign(new Error(message), { status, code: body?.code })
  },
)
export async function download(url, name, params) {
  try {
    const blob = await api.get(url, { params, responseType: 'blob' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  } catch (e) {
    toast.error(e.message)
  }
}
export default api
