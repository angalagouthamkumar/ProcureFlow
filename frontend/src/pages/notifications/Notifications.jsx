import { Link } from 'react-router-dom'
import { useRead } from '../../redux/store'
import useSave from '../../hooks/useSave'
import useAuth from '../../hooks/useAuth'
import { show, path } from '../../utils/helpers'
import { modules } from '../../services/resources'
import { allowed } from '../../utils/permissions'
import Button from '../../components/common/Button'
export default function Notifications({ rows }) {
  const { busy, save, error } = useSave(),
    u = useAuth(),
    count = useRead('notifications/unread-count', {}, { pollingInterval: 60000 })
  function read(url) {
    save(() => ({ url: 'notifications/' + url, method: 'patch' }))
  }
  return (
    <div className="inset stack">
      <div className="between">
        <h2>Inbox</h2>
        <Button disabled={busy || count.data?.unreadCount === 0} onClick={() => read('read-all')}>
          Mark all as read
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map((r) => {
        const m = Object.values(modules).find(
          (x) => x.single.replaceAll(' ', '').toLowerCase() === r.relatedEntityType?.toLowerCase(),
        )
        return (
          <article className="line stack" key={r._id}>
            <div className="between">
              <h3>{r.title}</h3>
              <small>
                {r.isRead ? 'Read' : 'Unread'} · {show('createdAt', r.createdAt)}
              </small>
            </div>
            <p>{r.message}</p>
            <div className="row">
              {m && r.relatedEntityId && allowed(u, m.read) && (
                <Link to={path(m.url, r.relatedEntityId)}>View {m.single}</Link>
              )}
              {!r.isRead && (
                <Button disabled={busy} onClick={() => read(r._id + '/read')}>
                  Mark as read
                </Button>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}
