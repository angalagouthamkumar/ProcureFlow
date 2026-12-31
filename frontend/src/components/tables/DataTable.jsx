import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react'
import Badge from '../common/StatusBadge'
import { show, human, path } from '../../utils/helpers'
export default function DataTable({ rows, resource, columns, sort = [], params = {}, update }) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="Records">
      <table>
        <thead>
          <tr>
            {columns.map((k) => {
              const dir =
                params.sortBy === k
                  ? params.sortOrder === 'desc'
                    ? 'descending'
                    : 'ascending'
                  : undefined
              const Icon = !dir ? ArrowUpDown : dir === 'ascending' ? ArrowUp : ArrowDown
              return (
                <th key={k} scope="col" aria-sort={dir}>
                  {sort.includes(k) ? (
                    <button
                      onClick={() =>
                        update({ sortBy: k, sortOrder: dir === 'ascending' ? 'desc' : 'asc' })
                      }
                    >
                      {human(k)}
                      <Icon size={13} />
                    </button>
                  ) : (
                    human(k)
                  )}
                </th>
              )
            })}
            {resource && (
              <th>
                <span className="sr-only">Open</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row._id}>
              {columns.map((k, i) => {
                const label = show(k, row[k], row.currency),
                  status = [
                    'status',
                    'priority',
                    'stockStatus',
                    'isActive',
                    'threeWayMatchStatus',
                  ].includes(k)
                return (
                  <td key={k} className={k.endsWith('Paise') ? 'amount' : ''}>
                    {status ? (
                      <Badge value={row[k]} />
                    ) : (
                      <span
                        className={'clip ' + (/Number$|sku|Reference$/.test(k) ? 'ref' : '')}
                        title={label}
                      >
                        {i === 0 && resource ? (
                          <Link to={path(resource, row._id)}>{label === '—' ? row._id : label}</Link>
                        ) : (
                          label
                        )}
                      </span>
                    )}
                  </td>
                )
              })}
              {resource && (
                <td>
                  <Link
                    aria-label={'Open ' + show(columns[0], row[columns[0]])}
                    to={path(resource, row._id)}
                  >
                    <ChevronRight size={18} />
                  </Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
