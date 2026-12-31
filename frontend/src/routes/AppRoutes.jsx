import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import Landing from '../pages/Landing'
import AuthLayout from '../layouts/AuthLayout'
import Login from '../pages/auth/Login'
import Register from '../pages/auth/Register'
import ForgotPassword from '../pages/auth/ForgotPassword'
import NotFound from '../pages/NotFound'
import Unauthorized from '../pages/Unauthorized'
import DashboardLayout from '../layouts/DashboardLayout'
import Loader from '../components/common/Loader'
import ProtectedRoute from './ProtectedRoute'
import RoleBasedRoute from './RoleBasedRoute'
import { modules } from '../services/resources'
const Dashboard = lazy(() => import('../pages/dashboard/Dashboard')),
  List = lazy(() => import('../pages/List')),
  Detail = lazy(() => import('../pages/Detail')),
  Form = lazy(() => import('../pages/Form')),
  Compare = lazy(() => import('../pages/quotations/CompareQuotations')),
  Reports = lazy(() => import('../pages/reports/Reports')),
  Settings = lazy(() => import('../pages/settings/Settings'))
function route(path, roles, element) {
  return {
    path,
    element: (
      <RoleBasedRoute roles={roles}>
        <Suspense fallback={<Loader />}>{element}</Suspense>
      </RoleBasedRoute>
    ),
  }
}
const pages = [
  route('', 'AEMPFS', <Dashboard />),
  route('settings', 'AEMPFS', <Settings />),
  route('reports', 'AMPF', <Reports />),
  route('quotations/compare/:id', 'AMPF', <Compare />),
  { path: 'unauthorized', element: <Unauthorized /> },
]
for (const [key, m] of Object.entries(modules)) {
  if (['dashboard', 'settings', 'reports'].includes(key)) continue
  pages.push(route(key, m.read, <List key={key} resource={key} />))
  if (['approvals', 'low-stock', 'notifications'].includes(key)) continue
  if (m.create) pages.push(route(key + '/new', m.create, <Form key={key + 'new'} resource={key} />))
  if (m.edit) pages.push(route(key + '/:id/edit', m.edit, <Form key={key + 'edit'} resource={key} />))
  pages.push(route(key + '/:id', m.read, <Detail key={key} resource={key} />))
}
export default function AppRoutes() {
  return <RouterProvider router={router} />
}
const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  {
    element: <ProtectedRoute guest />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <Login /> },
          { path: 'register', element: <Register /> },
          { path: 'forgot-password', element: <ForgotPassword /> },
        ],
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [{ path: 'app', element: <DashboardLayout />, children: pages }],
  },
  { path: '*', element: <NotFound /> },
])
