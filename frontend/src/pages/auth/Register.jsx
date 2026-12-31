import Login from './Login'
import Button from '../../components/common/Button'
export default function Register() {
  return import.meta.env.VITE_PUBLIC_REGISTRATION === 'true' ? (
    <Login register />
  ) : (
    <>
      <h1>Request access</h1>
      <p>
        Your organization manages accounts. Ask your administrator to add your work email, department and
        role.
      </p>
      <Button primary to="/login">
        Back to login
      </Button>
    </>
  )
}
