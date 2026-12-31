import { human } from '../../utils/helpers'
export default function StatusBadge({ value }) {
  const t = typeof value === 'boolean' ? (value ? 'active' : 'inactive') : value
  const tone = [
    'approved',
    'active',
    'completed',
    'paid',
    'delivered',
    'received',
    'matched',
    'selected',
    'confirmed',
    'in_stock',
  ].includes(t)
    ? 'good'
    : [
          'suspended',
          'out_of_stock',
          'rejected',
          'discrepancy',
          'urgent',
          'expired',
          'cancelled',
        ].includes(t)
      ? 'bad'
      : ['pending', 'submitted', 'low_stock', 'high', 'partially_paid', 'partially_delivered'].includes(
            t,
          )
        ? 'warn'
        : 'pressed'
  return t ? (
    <span className="badge" style={{ color: 'var(--' + tone + ')' }}>
      {human(t)}
    </span>
  ) : (
    '—'
  )
}
