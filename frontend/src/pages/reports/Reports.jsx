import { useSearchParams } from 'react-router-dom'
import { reportTypes } from '../../services/resources'
import { download } from '../../services/api'
import { canReport } from '../../utils/permissions'
import useAuth from '../../hooks/useAuth'
import List from '../List'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
import Unauthorized from '../Unauthorized'
export default function Reports() {
  const [params, set] = useSearchParams(),
    u = useAuth(),
    available = Object.keys(reportTypes).filter((t) => canReport(u, t)),
    type = params.get('report') || available[0]
  if (!available.includes(type)) return <Unauthorized />
  const filters = {
    inventory: ['stockStatus'],
    suppliers: ['status'],
    budgets: ['department', 'status'],
    spending: ['department', 'status'],
  }[type] || [
    'status',
    'fromDate',
    'toDate',
    ...(['purchase-orders', 'purchase-requests'].includes(type) ? ['department'] : []),
    ...(type !== 'purchase-requests' ? ['supplier'] : []),
  ]
  return (
    <div className="stack">
      <h1>Reports</h1>
      <Input label="Report">
        <select value={type} onChange={(e) => set({ report: e.target.value })}>
          {available.map((t) => (
            <option key={t} value={t}>
              {reportTypes[t].title}
            </option>
          ))}
        </select>
      </Input>
      <List
        key={type}
        resource={reportTypes[type].url}
        report={{
          type,
          filters,
          actions: (
            <div className="row">
              {['csv', 'pdf'].map((format) => (
                <Button
                  key={format}
                  onClick={() =>
                    download('reports/export', type + '.' + format, {
                      type,
                      format,
                      ...Object.fromEntries(
                        [...params]
                          .filter(([k]) => filters.includes(k))
                          .map(([k, v]) => [k, k === 'toDate' ? v + 'T23:59:59.999Z' : v]),
                      ),
                    })
                  }
                >
                  Download {format.toUpperCase()}
                </Button>
              ))}
            </div>
          ),
        }}
      />
      <small>Exports include up to 5,000 rows in CSV or 500 in PDF. Dates use UTC.</small>
    </div>
  )
}
