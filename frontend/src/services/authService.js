import toast from 'react-hot-toast'
import api, { saveToken, token } from './api'
import { session, signedOut } from '../redux/slices/authSlice'
import { resources, store } from '../redux/store'
function clear() {
  for (const q of store.dispatch(resources.util.getRunningQueriesThunk())) q.abort()
  store.dispatch(resources.util.resetApiState())
}
export function logout() {
  saveToken(null)
  store.dispatch(signedOut())
  clear()
  toast.dismiss()
}
window.addEventListener('session-ended', () => {
  logout()
  toast.error('Your session ended. Log in again.')
})
export async function restore() {
  const current = token()
  if (!current) return store.dispatch(session(null))
  try {
    const { data } = await api.get('auth/me')
    if (token() === current) store.dispatch(session(data.user))
  } catch (e) {
    if (token() === current) {
      store.dispatch(session(null))
      toast.error(e.message)
    }
  }
}
export async function signIn(body, register) {
  const { data } = await api.post(register ? 'auth/register' : 'auth/login', body)
  clear()
  saveToken(data.token)
  store.dispatch(session(data.user))
}
export async function changePassword(body) {
  const current = token()
  const { data } = await api.put('auth/change-password', body)
  if (token() === current) saveToken(data.token)
}
