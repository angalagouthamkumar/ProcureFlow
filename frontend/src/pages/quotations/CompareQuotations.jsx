import { useParams, Link } from 'react-router-dom'
import { useState } from 'react'
import { useRead } from '../../redux/store'
import State from '../../components/common/EmptyState'
import Button from '../../components/common/Button'
import Operation from '../../components/common/Operation'
import { money } from '../../utils/formatCurrency'
import { human, show } from '../../utils/helpers'
import useAuth from '../../hooks/useAuth'
import { actions } from '../../utils/actions'
export default function Compare() {
  const { id } = useParams(),
    u = useAuth(),
    q = useRead('quotations/compare/' + id),
    [picked, pick] = useState(null)
  return (
    <div className="stack">
      <h1>Compare quotations</h1>
      <State query={q}>
        {q.data && (
          <>
            <Link to={'/app/purchase-requests/' + id}>{q.data.purchaseRequest.title}</Link>
            <p>
              Complete offers rank first. Weighted scores reflect price, rating, delivery history, lead
              time and completion. The recommendation is advisory.
            </p>
            <div className="offers">
              {q.data.ranked.map((r) => {
                const s = r.supplier,
                  op = actions('quotations', r, u).find((a) => a.action === 'select')
                return (
                  <article className="panel stack" key={r.quotationId}>
                    <small>
                      {r.rank === 1 && r.completeness.isComplete ? 'Recommended' : 'Rank ' + r.rank} ·{' '}
                      {r.confidence} confidence
                    </small>
                    <h2>{s.companyName}</h2>
                    <Link className="ref" to={'/app/quotations/' + r.quotationId}>
                      {r.quotationNumber}
                    </Link>
                    <strong className="text-2xl">{money(r.totalAmountPaise, r.currency)}</strong>
                    <p>
                      {r.estimatedDeliveryDays} days · Valid until {show('validUntil', r.validUntil)}
                    </p>
                    <p>
                      Rating {s.rating ?? 'unavailable'} ·{' '}
                      {s.totalOrders
                        ? s.completedOrders +
                          ' of ' +
                          s.totalOrders +
                          ' orders completed, ' +
                          s.delayedOrders +
                          ' delayed'
                        : 'No order history'}
                    </p>
                    <strong>Score {r.totalScore} / 100</strong>
                    {Object.entries(r.scoreBreakdown).map(([key, x]) => (
                      <div key={key}>
                        <div className="between">
                          <small>{human(key)}</small>
                          {x.score}
                        </div>
                        <progress aria-label={human(key)} max="100" value={x.score} />
                      </div>
                    ))}
                    <p>
                      {r.explanation.replace(/(\d+) paise/g, (_, v) => money(Number(v), r.currency))}
                    </p>
                    {!r.completeness.isComplete && (
                      <p className="error">Incomplete coverage. Check missing quantities.</p>
                    )}
                    {op && r.completeness.isComplete && (
                      <Button
                        primary={r.rank === 1}
                        onClick={() => pick({ op, row: { ...r, _id: r.quotationId } })}
                      >
                        Select quotation
                      </Button>
                    )}
                  </article>
                )
              })}
            </div>
            {!q.data.ranked.length && <p className="empty">No eligible quotations yet.</p>}
            {q.data.excluded.map((x) => (
              <div key={x.quotationId} className="panel">
                <strong>{x.supplierName} · Excluded</strong>
                <p>{x.exclusionReasons.join(' ')}</p>
              </div>
            ))}
            {picked && <Operation resource="quotations" {...picked} close={() => pick(null)} />}
          </>
        )}
      </State>
    </div>
  )
}
