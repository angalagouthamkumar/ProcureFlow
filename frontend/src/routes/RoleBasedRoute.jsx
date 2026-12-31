import { useParams } from 'react-router-dom'
import NotFound from '../pages/NotFound'
import useAuth from '../hooks/useAuth'
import { allowed } from '../utils/permissions'
import Unauthorized from '../pages/Unauthorized'
export default function RoleBasedRoute({ roles, children }) {
  const user = useAuth(),
    { id } = useParams()
  if (id && !/^[a-f0-9]{24}$/i.test(id)) return <NotFound />
  return allowed(user, roles) ? children : <Unauthorized />
}
