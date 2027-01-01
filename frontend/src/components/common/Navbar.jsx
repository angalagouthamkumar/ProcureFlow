import { Bell, Menu, LogOut, Settings } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useState } from 'react'
import { useRead } from '../../redux/store'
import { logout } from '../../services/authService'
import { modules } from '../../services/resources'
import useAuth from '../../hooks/useAuth'
import Modal from './Modal'
import Button from './Button'
import { human } from '../../utils/helpers'
export default function Navbar({ open }) {
  const [profile, set] = useState(false),
    user = useAuth(),
    { data } = useRead('notifications/unread-count', {}, { pollingInterval: 60000 })
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
  const [, , key, part] = useLocation().pathname.split('/')
  return (
    <header className="bar between">
      <div className="row">
        <button
          className="icon drawerBtn"
          aria-label="Open navigation"
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            open()
          }}
        >
          <Menu />
        </button>
        <strong className="drawerBtn">{modules[key]?.title || 'Overview'}</strong>
        <nav aria-label="Breadcrumb">
          <Link to="/app">Workspace</Link> /{' '}
          {part ? (
            <Link to={'/app/' + key}>{modules[key]?.title}</Link>
          ) : (
            modules[key]?.title || 'Overview'
          )}
          {part && ' / ' + (part === 'new' ? 'New' : part === 'compare' ? 'Compare' : 'Details')}
        </nav>
      </div>
      <div className="row">
        <Link
          to="/app/notifications"
          className="icon relative"
          aria-label={'Notifications' + (data ? ', ' + data.unreadCount + ' unread' : '')}
        >
          <Bell size={20} />
          {data?.unreadCount > 0 && <span className="counter">{data.unreadCount}</span>}
        </Link>
        <button
          className="avatar"
          onClick={() => set(true)}
          aria-label={'Account menu, ' + initials}
        >
          {initials}
        </button>
      </div>
      {profile && (
        <Modal title={user.name} close={() => set(false)}>
          <p>
            {user.email} · {human(user.role)}
          </p>
          <Button to="/app/settings" onClick={() => set(false)}>
            <Settings size={17} />
            Settings
          </Button>
          <Button onClick={logout}>
            <LogOut size={17} />
            Log out
          </Button>
        </Modal>
      )}
    </header>
  )
}
