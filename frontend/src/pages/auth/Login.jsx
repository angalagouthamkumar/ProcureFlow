import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
import { signIn } from '../../services/authService'
export default function Login({ register = false }) {
  const [show, set] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    wait(true)
    fail('')
    try {
      await signIn(Object.fromEntries(new FormData(e.currentTarget)), register)
    } catch (err) {
      fail(err.message)
    } finally {
      wait(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <h1>{register ? 'Create employee account' : 'Welcome back'}</h1>
      <p>{register ? 'Use your work email to register.' : 'Log in to your procurement workspace.'}</p>
      {register && <Input name="name" label="Full name" required autoComplete="name" />}
      <Input name="email" type="email" label="Work email" autoComplete="username" required />
      <Input label="Password" required>
        <span className="relative">
          <input
            className="pr-12!"
            name="password"
            type={show ? 'text' : 'password'}
            required
            autoComplete={register ? 'new-password' : 'current-password'}
          />
          <button
            type="button"
            className="icon absolute right-1 top-0"
            aria-label={show ? 'Hide password' : 'Show password'}
            onClick={() => set(!show)}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
      </Input>
      {register ? (
        <small>Use 8–128 characters with upper and lower case, a number and a symbol.</small>
      ) : (
        <Link to="/forgot-password">Forgot password?</Link>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Button primary busy={busy} type="submit">
        {register ? 'Create account' : 'Log in'}
      </Button>
      <Link className="text-center" to={register ? '/login' : '/register'}>
        {register ? 'Back to login' : 'Need access?'}
      </Link>
    </form>
  )
}
