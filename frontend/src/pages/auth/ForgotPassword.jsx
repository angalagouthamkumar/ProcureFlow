import Button from '../../components/common/Button'
export default function ForgotPassword() {
  return (
    <>
      <h1>Recover access</h1>
      <p>
        Contact your organization’s administrator to recover your account. Self-service password reset is
        unavailable. Never share your password.
      </p>
      <Button primary to="/login">
        Back to login
      </Button>
    </>
  )
}
