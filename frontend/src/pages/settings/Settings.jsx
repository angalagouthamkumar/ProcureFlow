import { useState } from 'react'
import useAuth from '../../hooks/useAuth'
import useSave from '../../hooks/useSave'
import { changePassword, logout } from '../../services/authService'
import { human, name } from '../../utils/helpers'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
export default function Settings() {
  const u = useAuth(),
    { save, busy, error } = useSave(),
    [dense, set] = useState(localStorage.getItem('density') === 'compact')
  return (
    <div className="stack">
      <h1>Settings</h1>
      <div className="grid2 items-start">
        <section className="panel stack">
          <h2>{u.name}</h2>
          <p>{u.email}</p>
          <p>
            {human(u.role)} · {name(u.department || u.supplier) || 'Organization'}
          </p>
          <label className="row">
            <input
              type="checkbox"
              checked={dense}
              onChange={() => {
                const value = dense ? 'regular' : 'compact'
                localStorage.setItem('density', value)
                document.body.dataset.density = value
                set(!dense)
              }}
            />
            Compact tables
          </label>
          <Button onClick={logout}>Log out</Button>
        </section>
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const data = Object.fromEntries(new FormData(form))
            save(
              () => ({ execute: () => changePassword(data) }),
              () => form.reset(),
            )
          }}
        >
          <h2>Change password</h2>
          <p>
            Use 8–128 characters with upper and lower case, a number and a symbol. Other sessions will
            end.
          </p>
          {['currentPassword', 'newPassword', 'confirmPassword'].map((k) => (
            <Input
              key={k}
              label={human(k)}
              name={k}
              type="password"
              autoComplete={k === 'currentPassword' ? 'current-password' : 'new-password'}
              required
            />
          ))}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button type="submit" primary busy={busy}>
            Change password
          </Button>
        </form>
      </div>
    </div>
  )
}
