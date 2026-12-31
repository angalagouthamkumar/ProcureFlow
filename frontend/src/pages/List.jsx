import { useSearchParams, Link } from 'react-router-dom'
import { Plus, SlidersHorizontal } from 'lucide-react'
import { modules } from '../services/resources'
import { useRead } from '../redux/store'
import useAuth from '../hooks/useAuth'
import { allowed } from '../utils/permissions'
import { id, path, human } from '../utils/helpers'
import State from '../components/common/EmptyState'
import Button from '../components/common/Button'
import SearchBar from '../components/common/SearchBar'
import Pagination from '../components/common/Pagination'
import DataTable from '../components/tables/DataTable'
import Fields from '../components/forms/Fields'
import Notifications from './notifications/Notifications'
export default function List({ resource, report }) {
  const m = modules[resource],
    u = useAuth(),
    [search, set] = useSearchParams()
  const target =
    resource === 'approvals' ? 'purchase-requests' : resource === 'low-stock' ? 'inventory' : resource
  const filters = (report ? report.filters : m.filters).filter(
    (k) => !(k === 'department' && allowed(u, 'ME')) && !(k === 'supplier' && allowed(u, 'S')),
  )
  const params = Object.fromEntries(
    [...search].filter(([k]) => filters.includes(k) || ['page', 'sortBy', 'sortOrder'].includes(k)),
  )
  function update(changes) {
    const next = { ...params, page: 1, ...changes }
    if (report) next.report = report.type
    set(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '')), { replace: true })
  }
  const q = useRead(
    report ? 'reports/' + report.type : m.url,
    params.toDate ? { ...params, toDate: params.toDate + 'T23:59:59.999Z' } : params,
  )
  const filtered = filters.some((k) => params[k])
  return (
    <div className="stack">
      {!report && (
        <div className="between">
          <h1>{m.title}</h1>
          <div className="row">
            {resource === 'inventory' && <Button to="/app/low-stock">Low stock</Button>}
            {allowed(u, m.create) && (
              <Button primary to={path(resource, 'new')}>
                <Plus size={17} />
                {resource === 'payments' ? 'Record payment' : 'New ' + m.single}
              </Button>
            )}
          </div>
        </div>
      )}
      {resource === 'payments' && (
        <p>Record payments made outside ProcureFlow. This workspace does not transfer funds.</p>
      )}
      {resource === 'approvals' && (
        <div className="between">
          <p>Open a request to review its items and budget impact.</p>
          <Link to="/app/purchase-requests?status=pending&priority=urgent">Urgent requests →</Link>
        </div>
      )}
      {resource === 'quotations' && allowed(u, 'S') && (
        <p>Use the request ID shared by your procurement contact to prepare a quotation.</p>
      )}
      <section className="panel flush">
        <div className="inset stack">
          <div className="between">
            {filters.includes('search') && (
              <SearchBar
                initial={params.search || ''}
                onSearch={(search) => update({ search })}
                label={m.title}
              />
            )}
            {(filtered || params.sortBy) && (
              <Button onClick={() => set(report ? { report: report.type } : {})}>Clear filters</Button>
            )}
            {report?.actions}
          </div>
          {filters.some((k) => k !== 'search') && (
            <details open={report ? true : undefined}>
              <summary>
                <SlidersHorizontal size={16} /> Filters {filtered && 'applied'}
              </summary>
              <div className="grid3 pt-4">
                <Fields
                  resource={resource}
                  filters
                  fields={filters.filter((k) => k !== 'search').join(' ')}
                  values={params}
                  set={(k, x) => update({ [k]: id(x) })}
                />
              </div>
            </details>
          )}
          {!report &&
            Object.entries(params)
              .filter(([k]) => k !== 'page' && k !== 'search' && k !== 'sortOrder')
              .map(([k, v]) => (
                <small key={k}>
                  {human(k)} · {human(v)}
                </small>
              ))}
        </div>
        <State
          query={q}
          empty={filtered ? 'No records match these filters.' : 'No ' + m.title.toLowerCase() + ' yet.'}
        >
          {q.data &&
            (resource === 'notifications' ? (
              <Notifications rows={q.data} />
            ) : (
              <DataTable
                rows={q.data}
                resource={report && !allowed(u, m.read) ? null : target}
                columns={m.columns}
                sort={report ? [] : m.sort}
                params={params}
                update={update}
              />
            ))}
        </State>
        <Pagination page={q.page} onPage={(page) => update({ page })} />
      </section>
      {resource === 'low-stock' && <Link to="/app/inventory">All inventory</Link>}
    </div>
  )
}
