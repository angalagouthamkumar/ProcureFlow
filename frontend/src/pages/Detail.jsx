import { useLocation, useParams, Link } from 'react-router-dom'
import { useState } from 'react'
import { Download } from 'lucide-react'
import { useRead } from '../redux/store'
import { modules } from '../services/resources'
import { refs } from '../utils/constants'
import { human, id, name, path, show } from '../utils/helpers'
import { allowed, editable } from '../utils/permissions'
import { actions } from '../utils/actions'
import useAuth from '../hooks/useAuth'
import { download } from '../services/api'
import State from '../components/common/EmptyState'
import Button from '../components/common/Button'
import Badge from '../components/common/StatusBadge'
import Operation from '../components/common/Operation'
import Match from './invoices/InvoiceDetails'
import Utilization from './budgets/BudgetDetails'
function expiredOffer(r) {
  return new Date(r.validUntil) < new Date()
}
function Facts({ row, currency }) {
  const u = useAuth()
  return (
    <dl className="facts">
      {Object.entries(row)
        .filter(
          ([k, v]) =>
            v != null &&
            v !== '' &&
            ![
              'nameNormalized',
              'companyNameNormalized',
              '__v',
              'id',
              'documentPath',
              'passwordHash',
              'tokenVersion',
            ].includes(k) &&
            (!Array.isArray(v) || v.length),
        )
        .map(([k, v]) => {
          const ref = refs[k],
            text = show(k, v, currency)
          return (
            <div key={k}>
              <dt>{k === '_id' ? 'Record ID' : human(k)}</dt>
              <dd>
                {['previousState', 'updatedState', 'metadata'].includes(k) && typeof v === 'object' ? (
                  <Facts row={v} currency={currency} />
                ) : ref && !Array.isArray(v) && allowed(u, modules[ref].read) ? (
                  <Link to={path(ref, id(v))}>{text}</Link>
                ) : typeof v === 'object' && !Array.isArray(v) && !name(v) ? (
                  <Facts row={v} currency={currency} />
                ) : k === 'status' ? (
                  <Badge value={v} />
                ) : (
                  text
                )}
              </dd>
            </div>
          )
        })}
    </dl>
  )
}
function Items({ items, currency }) {
  const keys = [
    'nameSnapshot',
    'description',
    'quantity',
    'unitOfMeasurement',
    'deliveredQuantity',
    'orderedQuantity',
    'receivedQuantity',
    'acceptedQuantity',
    'rejectedQuantity',
    'damagedQuantity',
    'estimatedUnitPricePaise',
    'unitPricePaise',
    'discountPaise',
    'gstRate',
    'taxAmountPaise',
    'estimatedLineTotalPaise',
    'lineTotalPaise',
    'inspectionNotes',
    'notes',
  ].filter((k) => items.some((r) => r[k] !== undefined && r[k] !== ''))
  return (
    <section className="panel flush">
      <h2 className="inset">Line items</h2>
      <div className="scroll" role="region" aria-label="Line items" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {keys.map((k) => (
                <th key={k}>{human(k).replace(' snapshot', '')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((r, i) => (
              <tr key={i}>
                {keys.map((k) => (
                  <td key={k}>
                    {show(k, r[k], currency)}
                    {k === 'gstRate' ? '%' : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
export default function Detail({ resource: k }) {
  const { id: rid } = useParams(),
    u = useAuth(),
    m = modules[k],
    q = useRead(k + '/' + rid),
    { state } = useLocation(),
    [op, set] = useState(null)
  const r = k === 'inventory' ? q.data?.inventory : q.data
  if (!r || q.isError) return <State query={q} />
  const s = r.status,
    can = (roles) => allowed(u, roles),
    pr = k === 'purchase-requests',
    po = k === 'purchase-orders',
    qt = k === 'quotations',
    inv = k === 'invoices'
  const next = actions(k, r, u)
  const arrays = Object.entries({ ...r, recentMovements: q.data.recentMovements }).filter(
    ([a, x]) => Array.isArray(x) && x.length && typeof x[0] === 'object' && a !== 'items',
  )
  const facts = Object.fromEntries(
    Object.entries(r).filter(([a]) => a !== 'items' && !arrays.some(([key]) => key === a)),
  )
  if (po) {
    delete facts.deliveryAddressSnapshot
    delete facts.billingAddressSnapshot
  }
  const total = Object.fromEntries(Object.entries(facts).filter(([key]) => key.endsWith('Paise')))
  for (const key in total) delete facts[key]
  const expired = qt && expiredOffer(r)
  return (
    <div className="stack">
      <Link to={path(k)}>← {m.title}</Link>
      <div className="between">
        <div className="row">
          <h1>{k === 'audit-logs' ? human(r.action) : name(r) || m.title}</h1>
          {(s || r.stockStatus || r.isActive != null) && (
            <Badge value={s || r.stockStatus || r.isActive} />
          )}
          {expired && <Badge value="expired" />}
        </div>
        <div className="row">
          {allowed(u, m.edit) && editable(k, r, u) && <Button to={path(k, rid + '/edit')}>Edit</Button>}
          {po && (
            <Button onClick={() => download(k + '/' + rid + '/pdf', r.orderNumber + '.pdf')}>
              <Download size={16} />
              Order PDF
            </Button>
          )}
          {(qt || inv) && r.documentPath && (
            <Button onClick={() => download(k + '/' + rid + '/document', name(r) + '.pdf')}>
              Download PDF
            </Button>
          )}
          {(qt || (pr && s === 'approved')) && can('AMPF') && (
            <Button to={'/app/quotations/compare/' + (qt ? id(r.purchaseRequest) : rid)}>
              Compare quotations
            </Button>
          )}
          {pr && s === 'approved' && can('AP') && (
            <>
              <Button primary to={'/app/quotations/new?purchaseRequest=' + rid}>
                New quotation
              </Button>
              <Button to={'/app/purchase-orders/new?purchaseRequest=' + rid}>New purchase order</Button>
            </>
          )}
          {qt &&
            s === 'selected' &&
            can('AP') &&
            !expired &&
            r.purchaseRequest?.status === 'approved' && (
              <Button
                primary
                to={
                  '/app/purchase-orders/new?purchaseRequest=' +
                  id(r.purchaseRequest) +
                  '&selectedQuotation=' +
                  rid
                }
              >
                Create purchase order
              </Button>
            )}
          {po && can('AP') && ['confirmed', 'shipped', 'partially_delivered'].includes(s) && (
            <Button primary to={'/app/goods-receipts/new?purchaseOrder=' + rid}>
              Record receipt
            </Button>
          )}
          {po && can('AFS') && !['draft', 'pending', 'cancelled'].includes(s) && (
            <Button to={'/app/invoices/new?purchaseOrder=' + rid}>New invoice</Button>
          )}
          {inv && can('AF') && ['approved', 'partially_paid'].includes(s) && (
            <Button primary to={'/app/payments/new?invoice=' + rid}>
              Record payment
            </Button>
          )}
          {next.map((a, i) => (
            <Button
              key={a.action}
              primary={i === 0 && !['cancel', 'reject', 'reverse', ''].includes(a.action)}
              danger={['cancel', 'reject', 'reverse', ''].includes(a.action)}
              onClick={() => set(a)}
            >
              {a.title}
            </Button>
          ))}
        </div>
      </div>
      {op && <Operation row={r} resource={k} op={op} close={() => set(null)} />}
      {(state?.warnings?.length || r.duplicateMatches?.length) > 0 && (
        <div className="notice">
          Possible duplicate requests ·{' '}
          {(state?.warnings || r.duplicateMatches).map((x) => x.requestNumber).join(', ')}. Review before
          submitting.
        </div>
      )}
      {po && (
        <div className="panel stack">
          <h2>Related records</h2>
          <div className="row">
            {['goods-receipts', 'invoices', 'payments']
              .filter((x) => can(modules[x].read))
              .map((x) => (
                <Link key={x} to={path(x) + '?purchaseOrder=' + rid}>
                  {modules[x].title} →
                </Link>
              ))}
          </div>
        </div>
      )}
      {inv && <Match row={r} />}
      {po && (
        <div className="grid2">
          {['deliveryAddressSnapshot', 'billingAddressSnapshot'].map((key) => {
            const dest = r[key]
            return (
              dest && (
                <section className="panel stack" key={key}>
                  <h2>{key.startsWith('delivery') ? 'Deliver to' : 'Bill to'}</h2>
                  <p>
                    {[
                      dest.recipientName,
                      dest.line1,
                      dest.line2,
                      dest.city,
                      dest.state,
                      dest.postalCode,
                      dest.country,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  {dest.gstin && <code>GSTIN {dest.gstin}</code>}
                </section>
              )
            )
          })}
        </div>
      )}
      {k === 'budgets' && <Utilization row={r} />}
      {Object.keys(total).length > 0 && (
        <section className="panel">
          <Facts row={total} currency={r.currency} />
        </section>
      )}
      {r.items && <Items items={r.items} currency={r.currency} />}
      <section className="panel stack">
        <h2>{human(m.single)} details</h2>
        <Facts row={facts} currency={r.currency} />
      </section>
      {arrays.map(([key, list]) => (
        <section key={key} className="panel stack">
          <h2>{human(key)}</h2>{' '}
          {key.endsWith('History') ? (
            <ol className="history">
              {list.map((x, i) => (
                <li key={i}>
                  <div className="between">
                    <strong>
                      {human(x.toStatus || x.action || 'Update')} ·{' '}
                      {x.actor?.name || human(x.role || 'System')}
                    </strong>
                    <small>{show('actedAt', x.actedAt || x.changedAt)}</small>
                  </div>
                  <p>{x.comments}</p>
                </li>
              ))}
            </ol>
          ) : (
            list.map((x, i) => <Facts key={i} row={x} currency={r.currency} />)
          )}
        </section>
      ))}
    </div>
  )
}
