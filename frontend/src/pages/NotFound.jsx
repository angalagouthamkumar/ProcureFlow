import { Link } from 'react-router-dom'
export default function NotFound() {
  return (
    <main className="panel stack m-6">
      <h1>Page not found</h1>
      <Link to="/">Return home</Link>
    </main>
  )
}
