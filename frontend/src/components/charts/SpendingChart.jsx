import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts'
import { useRead } from '../../redux/store'
import State from '../common/EmptyState'
import { money } from '../../utils/formatCurrency'
const views = {
  spending: [
    'Monthly spending',
    'period',
    'orderedValuePaise',
    'Order value',
    'paidExpenditurePaise',
    'Paid',
  ],
  'order-status': ['Orders by status', 'status', 'count', 'Orders'],
  'supplier-performance': [
    'Supplier performance',
    'companyName',
    'completionRatePercent',
    'Completion %',
    'onTimeRatePercent',
    'On time %',
  ],
  'department-spending': [
    'Department spending',
    'departmentCode',
    'spentAmountPaise',
    'Spent',
    'committedAmountPaise',
    'Committed',
  ],
}
export default function Chart({ view }) {
  const q = useRead('dashboard/' + view),
    [title, x, y, label, z, other] = views[view],
    rows = q.data?.series || q.data?.statuses || q.data?.departments || q.data
  const line = view === 'spending' && rows?.length > 1,
    Graph = line ? LineChart : BarChart,
    Series = line ? Line : Bar
  const financial = y.endsWith('Paise')
  return (
    <section className="panel stack">
      <h2>{title}</h2>
      <State query={q}>
        {rows?.some((row) => row[y] != null) ? (
          <>
            <div className="graph" aria-label={title}>
              <ResponsiveContainer width="100%" height="100%">
                <Graph
                  {...(!line ? { maxBarSize: 64 } : {})}
                  data={rows}
                  margin={{ left: 0, right: 14, top: 10 }}
                >
                  <CartesianGrid vertical={false} stroke="var(--divider)" />
                  <XAxis
                    stroke="var(--secondary)"
                    dataKey={x}
                    tickFormatter={(s) => String(s).replaceAll('_', ' ')}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="var(--secondary)"
                    width={62}
                    tickFormatter={(n) =>
                      financial
                        ? '₹' + Intl.NumberFormat('en-IN', { notation: 'compact' }).format(n / 100)
                        : n
                    }
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Legend />
                  <Tooltip formatter={(n) => (financial ? money(n) : n)} />
                  <Series
                    name={label}
                    type="monotone"
                    dataKey={y}
                    stroke="var(--blue)"
                    strokeWidth={2}
                    fill="var(--blue)"
                    isAnimationActive={false}
                  />
                  {z && (
                    <Series
                      type="monotone"
                      name={other}
                      dataKey={z}
                      stroke="var(--ink)"
                      fill="var(--ink)"
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  )}
                </Graph>
              </ResponsiveContainer>
            </div>
            <details>
              <summary>View chart values</summary>
              {rows.map((r) => (
                <p key={r[x]}>
                  {r[x]} · {label} {financial ? money(r[y]) : (r[y] ?? '—')} {z && other}{' '}
                  {z && (financial ? money(r[z]) : (r[z] ?? '—'))}
                </p>
              ))}
            </details>
          </>
        ) : (
          <p className="empty">No {title.toLowerCase()} to chart yet.</p>
        )}
      </State>
    </section>
  )
}
