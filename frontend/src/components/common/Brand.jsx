import { Link } from 'react-router-dom'
export default function Brand({ compact }) {
  return (
    <Link to="/" className="brand" aria-label="ProcureFlow home">
      <img src="/flow.svg" width="32" height="32" alt="" />
      {!compact && 'ProcureFlow'}
    </Link>
  )
}
