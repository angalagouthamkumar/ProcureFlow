import { Link } from 'react-router-dom'
export default function Unauthorized() {
  return (
    <div className="panel stack">
      <h1>Access restricted</h1>
      <p>Your account cannot open this page.</p>
      <Link to="/app">Back to overview</Link>
    </div>
  )
}
