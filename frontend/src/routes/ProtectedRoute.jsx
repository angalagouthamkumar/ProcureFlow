import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSelector } from 'react-redux'
import Loader from '../components/common/Loader'
export default function ProtectedRoute({ guest = false }) {
  const { checking, user, explicit } = useSelector((s) => s.auth),
    l = useLocation()
  if (checking) return <Loader />
  const dest = l.state?.from
  if (guest)
    return user ? <Navigate replace to={dest?.startsWith('/app/') ? dest : '/app'} /> : <Outlet />
  return user ? (
    <Outlet />
  ) : (
    <Navigate replace to="/login" state={explicit ? null : { from: l.pathname + l.search }} />
  )
}
