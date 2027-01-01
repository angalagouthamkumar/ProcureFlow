import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import useAuth from '../../hooks/useAuth'
import { codes } from '../../utils/permissions'
import { human, show } from '../../utils/helpers'
import { money } from '../../utils/formatCurrency'
import { modules } from '../../services/resources'
import { useRead } from '../../redux/store'
import Stat from '../../components/dashboard/StatCard'
import Chart from '../../components/charts/SpendingChart'
import State from '../../components/common/EmptyState'
import Button from '../../components/common/Button'
import DataTable from '../../components/tables/DataTable'
const config = {
  A: ['Overview', 'Review approvals', 'approvals', 'approvals', 'spending'],
  E: ['My requests', 'New purchase request', 'purchase-requests/new', 'purchase-requests'],
  M: ['Department overview', 'Review approvals', 'approvals', 'approvals', 'order-status'],
  P: [
    'Procurement overview',
    'Review approved requests',
    'purchase-requests?status=approved',
    'purchase-requests',
    'order-status',
  ],
  S: ['Assigned orders', 'View orders', 'purchase-orders', 'purchase-orders', 'order-status'],
  F: ['Finance overview', 'Review invoices', 'invoices', 'invoices', 'spending'],
}
function Queue({ resource, role }) {
  const m = modules[resource],
    url = resource === 'approvals' ? 'purchase-requests' : resource
  const q = useRead(m.url, { limit: 5, ...(role === 'P' ? { status: 'approved' } : {}) })
  return (
    <section className="panel flush">
      <div className="between inset">
        <h2>{role === 'P' ? 'Approved requests' : m.title}</h2>
        <Link to={'/app/' + resource + (role === 'P' ? '?status=approved' : '')}>View all</Link>
      </div>
      <State query={q} empty={'No ' + m.title.toLowerCase() + ' yet.'}>
        {q.data && (
          <DataTable
            rows={q.data}
            resource={url}
            columns={m.columns.filter((k) => !['supplier', 'department'].includes(k))}
          />
        )}
      </State>
    </section>
  )
}
function Counter({ url, status, label }) {
  const q = useRead(url, { status, limit: 1 })
  return (
    <Stat
      label={label || human(status)}
      value={q.isError ? 'Unavailable' : q.page?.total}
      to={url + '?status=' + status}
    />
  )
}
function Signals({ role }) {
  const q = useRead('dashboard/recent-activity', { limit: 5 }),
    a = useRead('APF'.includes(role) ? 'dashboard/alerts' : null)
  return (
    <div className="grid2">
      <section className="panel stack">
        <h2>Recent activity</h2>
        <State query={q} empty="No activity yet.">
          {q.data?.map((x) => (
            <div className="between" key={x._id}>
              <span>
                {human(x.entityType)} · {human(x.action)}
              </span>
              <small>{show('actionAt', x.actionAt)}</small>
            </div>
          ))}
        </State>
      </section>
      {'APF'.includes(role) ? (
        <section className="panel stack">
          <h2>Attention needed</h2>
          <State query={a}>
            {Object.entries(a.data?.counts || {}).map(([k, n]) => (
              <div key={k} className="between">
                <span>{human(k)}</span>
                <strong>{n}</strong>
              </div>
            ))}
          </State>
        </section>
      ) : (
        <Link className="panel" to="/app/notifications">
          Open your notifications →
        </Link>
      )}
    </div>
  )
}
export default function Dashboard() {
  const user = useAuth(),
    r = codes[user.role],
    [title, cta, to, resource, view] = config[r],
    q = useRead('dashboard/summary'),
    s = q.data
  const [chart, set] = useState(view)
  return (
    <div className="stack">
      <div className="between">
        <div>
          <h1>{title}</h1>
          <small>
            {user.name} · {human(user.role)}
          </small>
        </div>
        <Button primary to={'/app/' + to}>
          {cta}
          <ArrowRight size={17} />
        </Button>
      </div>
      <State query={q}>
        {s && (
          <div className="stats">
            {r === 'E' &&
              ['draft', 'pending', 'approved', 'rejected'].map((status) => (
                <Counter key={status} url="purchase-requests" status={status} />
              ))}
            {'AM'.includes(r) && (
              <Stat
                label="Pending approvals"
                value={s.purchaseRequests.pendingApprovals}
                to="approvals"
              />
            )}
            {r === 'A' && (
              <>
                <Stat
                  label="Purchase requests"
                  value={s.purchaseRequests.total}
                  to="purchase-requests"
                />
                <Stat
                  label="Active suppliers"
                  value={s.catalog.activeSuppliers}
                  to="suppliers?status=active"
                />
              </>
            )}
            {r === 'M' &&
              ['approved', 'rejected'].map((status) => (
                <Counter key={status} url="purchase-requests" status={status} />
              ))}
            {r === 'P' && (
              <>
                <Counter label="Approved requests" url="purchase-requests" status="approved" />
                <Counter label="Quotes to compare" url="quotations" status="submitted" />
                <Stat label="Low stock" value={s.catalog.lowStockProducts} to="low-stock" />
              </>
            )}
            {r === 'S' && (
              <>
                <Counter label="Awaiting confirmation" url="purchase-orders" status="sent" />
                <Counter label="Submitted quotes" url="quotations" status="submitted" />
              </>
            )}
            {r === 'F' && (
              <>
                <Counter url="invoices" status="discrepancy" label="Discrepancies" />
                <Counter url="invoices" status="matched" label="Ready for approval" />
                <Counter url="invoices" status="partially_paid" label="Partially paid" />
              </>
            )}
            {'APS'.includes(r) && (
              <Stat label="Purchase orders" value={s.purchaseOrders.total} to="purchase-orders" />
            )}
            {'AFS'.includes(r) && (
              <Stat
                label="Outstanding invoices"
                value={money(s.finance.outstandingInvoiceAmountPaise)}
                to="invoices"
              />
            )}
            {'AFM'.includes(r) && (
              <Stat
                label="Available budget"
                value={money(s.budgets.remainingAmountPaise)}
                to="budgets"
              />
            )}
            {'AF'.includes(r) && (
              <Stat
                label="Recorded spend"
                value={money(s.finance.actualPaidExpenditurePaise)}
                to="payments"
              />
            )}
            {r === 'A' && <Stat label="Low stock" value={s.catalog.lowStockProducts} to="low-stock" />}
          </div>
        )}
      </State>
      <Queue resource={resource} role={r} />
      {view && (
        <>
          <div className="row">
            {(r === 'M'
              ? ['order-status', 'department-spending']
              : r === 'S'
                ? ['order-status', 'supplier-performance']
                : ['spending', 'order-status', 'supplier-performance', 'department-spending']
            ).map((k) => (
              <Button key={k} aria-pressed={chart === k} onClick={() => set(k)}>
                {human(k)}
              </Button>
            ))}
          </div>
          <Chart view={chart} />
          {'APF'.includes(r) && (
            <small>
              Monetary totals include INR records only. Review individual records for other currencies.
            </small>
          )}
        </>
      )}
      <Signals role={r} />
    </div>
  )
}
