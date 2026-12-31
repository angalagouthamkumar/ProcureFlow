import { Plus, Trash2 } from 'lucide-react'
import Button from '../common/Button'
import Fields from './Fields'
import { money, estimate, decimal } from '../../utils/formatCurrency'
export default function Lines({ resource, fields, lines, change, currency }) {
  const receipt = resource === 'goods-receipts',
    request = resource === 'purchase-requests'
  const totals = lines.map((line) => {
    try {
      return estimate(line.quantity, line[request ? 'estimatedUnitPricePaise' : 'unitPricePaise'])
    } catch {
      return null
    }
  })
  function set(i, k, v) {
    const next = { ...lines[i], [k]: v }
    if (k === 'product' && v)
      Object.assign(next, {
        description: v.name,
        unitOfMeasurement: v.unitOfMeasurement,
        [request ? 'estimatedUnitPricePaise' : 'unitPricePaise']: decimal(v.referenceUnitPricePaise),
        gstRate: v.gstRate,
      })
    if (receipt && ['acceptedQuantity', 'rejectedQuantity'].includes(k))
      next.receivedQuantity = Number(next.acceptedQuantity || 0) + Number(next.rejectedQuantity || 0)
    change(lines.map((r, j) => (i === j ? next : r)))
  }
  return (
    <section className="panel stack">
      <div className="between">
        <h2>Line items</h2>
        <small>
          {lines.length} {lines.length === 1 ? 'item' : 'items'}
        </small>
      </div>
      {lines.map((r, i) => (
        <fieldset className="line stack" key={i}>
          <legend className="sr-only">Item {i + 1}</legend>
          <div className="between">
            <strong>{r.product?.name || 'Item ' + (i + 1)}</strong>
            <div className="row">
              {!receipt && <strong>{money(totals[i], currency)}</strong>}
              {lines.length > 1 && !receipt && (
                <button
                  type="button"
                  className="icon danger"
                  aria-label={'Remove item ' + (i + 1)}
                  onClick={() => change(lines.filter((_, j) => i !== j))}
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
          {receipt && (
            <p>
              Ordered {r.ordered} · Accepted previously {r.delivered} · Remaining {r.remaining}
            </p>
          )}
          <div className="grid3">
            <Fields
              resource={resource}
              fields={fields}
              values={r}
              currency={currency}
              set={(k, v) => set(i, k, v)}
            />
          </div>
          {receipt && Number(r.acceptedQuantity) > r.remaining && (
            <p role="alert" className="error">
              Accept at most {r.remaining} units.
            </p>
          )}
        </fieldset>
      ))}
      {!receipt && (
        <div className="between">
          <Button disabled={lines.length >= 100} onClick={() => change([...lines, { quantity: 1 }])}>
            <Plus size={16} />
            Add item
          </Button>
          <div>
            <small>{request ? 'Estimated total' : 'Before discounts, tax and freight'}</small>
            <h2 aria-live="polite">
              {totals.includes(null)
                ? '—'
                : money(
                    totals.reduce((a, b) => a + b, 0),
                    currency,
                  )}
            </h2>
          </div>
        </div>
      )}
    </section>
  )
}
