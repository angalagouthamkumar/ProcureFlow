import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
export default function StatCard({ to, label, value }) {
  return (
    <Link to={'/app/' + to} className="stat">
      <span className="between">
        {label}
        <ArrowUpRight size={16} />
      </span>
      <strong>{value ?? '—'}</strong>
    </Link>
  )
}
