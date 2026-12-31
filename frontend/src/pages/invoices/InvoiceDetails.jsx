import { money } from '../../utils/formatCurrency'
import { id, human } from '../../utils/helpers'
import Badge from '../../components/common/StatusBadge'
export default function Match({ row }) {
  const po = row.purchaseOrder
  return (
    <section className="panel stack">
      <div className="between">
        <h2>Three-way match</h2>
        <Badge value={row.threeWayMatchStatus} />
      </div>
      <p>
        Accepted quantities come from deliveries recorded on the order. Matching also accounts for other
        active invoices.
      </p>
      <div className="scroll" role="region" aria-label="Invoice comparison" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {[
                'Product',
                'Ordered',
                'Accepted',
                'Invoiced',
                'PO price',
                'Invoice price',
                'PO GST',
                'Invoice GST',
                'Check',
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {row.items.map((line, i) => {
              const item = po?.items?.find((x) =>
                line.product
                  ? id(line.product) === id(x.product)
                  : x.nameSnapshot.toLowerCase() === line.description.toLowerCase(),
              )
              const issues = row.discrepancies?.filter((d) => d.field.startsWith('items.' + i + '.'))
              return (
                <tr key={i}>
                  <td>{line.description}</td>
                  <td>{item?.quantity ?? '—'}</td>
                  <td>{item?.deliveredQuantity ?? '—'}</td>
                  <td>{line.quantity}</td>
                  <td>{money(item?.unitPricePaise, po?.currency)}</td>
                  <td>{money(line.unitPricePaise, row.currency)}</td>
                  <td>{item ? item.gstRate + '%' : '—'}</td>
                  <td>{line.gstRate}%</td>
                  <td>
                    {!item
                      ? 'Missing from order'
                      : issues?.length
                        ? 'Review line'
                        : human(row.threeWayMatchStatus)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {row.discrepancies?.map((x, i) => (
        <div key={i} className="error">
          <strong>{x.notes?.replace(/(\d+) paise/g, (_, v) => money(Number(v), row.currency))}</strong>
          <p>
            Expected{' '}
            {x.field.endsWith('Paise') ? money(Number(x.expected), row.currency) : String(x.expected)} ·
            Received{' '}
            {x.field.endsWith('Paise') ? money(Number(x.actual), row.currency) : String(x.actual)}
          </p>
        </div>
      ))}
      {row.status === 'discrepancy' && (
        <p>
          Correct the invoice or verify receipt quantities, then run matching again. Document any
          authorized exception.
        </p>
      )}
    </section>
  )
}
