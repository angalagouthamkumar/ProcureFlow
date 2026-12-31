import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Confirm from './ConfirmDialog'
import Fields from '../forms/Fields'
import { convert } from '../../utils/validators'
import { money } from '../../utils/formatCurrency'
import { id, name } from '../../utils/helpers'
import { useRead } from '../../redux/store'
import useSave from '../../hooks/useSave'
export default function Operation({ resource: k, row, op, close }) {
  const [v, set] = useState({})
  const { busy, error, save } = useSave(),
    go = useNavigate()
  const approve = k === 'purchase-requests' && op.action === 'approve'
  const filter = approve ? { department: id(row.department), status: 'active' } : {}
  const budgets = useRead(approve ? 'budgets' : null, { ...filter, limit: 25 })
  let fields = op.fields
  if (op.action === 'role') fields = v.role === 'supplier' ? 'role! supplier!' : 'role! department'
  if (k === 'products') fields = ''
  if (op.action === 'match' && v.override) fields = 'override overrideReason!'
  function submit() {
    save(
      () => {
        const data = convert(fields, v)
        if (op.action === 'role') {
          if (data.role === 'supplier') data.department = null
          else data.supplier = null
        }
        if (op.action === 'match' && data.override && !data.overrideReason?.trim())
          throw Error('Explain the override before continuing.')
        return {
          url: k + '/' + row._id + (op.action ? '/' + op.action : ''),
          method: op.method,
          data:
            k === 'products' && op.action === 'status' ? { isActive: true } : fields ? data : undefined,
          keyed: approve,
        }
      },
      () => {
        close()
        if (k === 'quotations' && op.action === 'select') go('/app/quotations/' + row._id)
      },
    )
  }
  return (
    <Confirm
      title={op.title}
      submit={submit}
      busy={busy}
      close={close}
      error={error}
      danger={['reject', 'cancel', 'reverse'].includes(op.action) || op.method === 'delete'}
    >
      <p>
        {name(row)} ·{' '}
        {{
          submit: 'This moves the draft into review.',
          send: 'The assigned supplier will be notified.',
          approve: 'Review the details before approving.',
          reverse:
            'The payment will remain in history and its amount will be added back to the balance.',
          match: 'Compare invoice lines with the order and accepted receipts.',
          select: 'Other submitted offers for this request will be rejected.',
          complete: 'Unused budget commitments will be released.',
          cancel: 'This action cannot be undone.',
        }[op.action] || 'Confirm this change to continue.'}
      </p>
      {approve && (
        <div className="notice">
          Reserve {money(row.estimatedTotalPaise, row.currency)}. Leave budget blank for automatic
          selection.
          {budgets.error?.message}
          {budgets.data
            ?.filter((b) => b.currency === row.currency && (!v.budgetId || id(v.budgetId) === b._id))
            .map((b) => (
              <p key={b._id}>
                {b.name} · {money(b.remainingAmountPaise, b.currency)} available ·{' '}
                {money(b.remainingAmountPaise - row.estimatedTotalPaise, b.currency)} after approval
              </p>
            ))}
        </div>
      )}
      <Fields
        resource={k}
        fields={fields}
        values={v}
        set={(a, x) => set((old) => ({ ...old, [a]: x }))}
        options={{ budgets: filter }}
      />
    </Confirm>
  )
}
