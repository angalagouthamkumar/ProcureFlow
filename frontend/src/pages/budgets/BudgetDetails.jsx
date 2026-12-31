import { money } from '../../utils/formatCurrency'
export default function Utilization({ row: r }) {
  const used = r.spentAmountPaise + r.committedAmountPaise,
    percent = r.allocatedAmountPaise ? Number(((used / r.allocatedAmountPaise) * 100).toFixed(2)) : 0
  return (
    <div className="panel stack">
      <h2>{money(r.remainingAmountPaise, r.currency)} available</h2>
      <progress aria-label="Budget used" value={percent} max="100" />
      <p>
        {percent}% utilized · {money(r.committedAmountPaise, r.currency)} reserved for open purchases ·{' '}
        {money(r.spentAmountPaise, r.currency)} spent
      </p>
      {percent >= 90 && <strong className="danger">Near the allocation limit</strong>}
    </div>
  )
}
