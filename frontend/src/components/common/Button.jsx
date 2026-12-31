import { Link } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
export default function Button({ to, busy, primary, danger, children, className = '', ...props }) {
  const style = 'btn ' + (primary ? 'primary ' : danger ? 'danger ' : '') + className
  return to ? (
    <Link className={style} to={to} {...props}>
      {children}
    </Link>
  ) : (
    <button
      type="button"
      {...props}
      disabled={busy || props.disabled}
      aria-busy={!!busy}
      className={style}
    >
      {busy && <LoaderCircle size={16} className="animate-spin" />}
      {children}
    </button>
  )
}
