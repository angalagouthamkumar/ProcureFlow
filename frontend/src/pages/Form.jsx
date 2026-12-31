import { useState, useRef, useEffect } from 'react'
import { useParams, useSearchParams, useNavigate, useBlocker } from 'react-router-dom'
import { modules } from '../services/resources'
import { forms } from '../utils/constants'
import { id, path, name } from '../utils/helpers'
import { convert, attachment } from '../utils/validators'
import { money, decimal } from '../utils/formatCurrency'
import { allowed, editable } from '../utils/permissions'
import useAuth from '../hooks/useAuth'
import useSave from '../hooks/useSave'
import { useRead } from '../redux/store'
import Unauthorized from './Unauthorized'
import Fields from '../components/forms/Fields'
import Lines from '../components/forms/PurchaseRequestForm'
import Button from '../components/common/Button'
import Confirm from '../components/common/ConfirmDialog'
import State from '../components/common/EmptyState'
export default function Form({ resource }) {
  const { id: record } = useParams(),
    user = useAuth(),
    query = useRead(record ? resource + '/' + record : null)
  if (!record) return <Editor resource={resource} />
  return (
    <State query={query}>
      {query.data &&
        (editable(resource, query.data, user) ? (
          <Editor key={record} resource={resource} row={query.data} />
        ) : (
          <Unauthorized />
        ))}
    </State>
  )
}
function Editor({ resource: k, row }) {
  const m = modules[k],
    schema = forms[k],
    edit = !!row,
    user = useAuth(),
    go = useNavigate(),
    [params] = useSearchParams()
  const supplier = allowed(user, 'S'),
    order = k === 'purchase-orders',
    receipt = k === 'goods-receipts',
    invoice = k === 'invoices',
    payment = k === 'payments',
    quote = k === 'quotations',
    pr = k === 'purchase-requests'
  let fields = edit
    ? schema.edit ||
      schema.fields
        .split(' ')
        .filter((a) => !schema.omit?.split(' ').includes(a.replace('!', '')))
        .join(' ')
    : schema.fields
  if (supplier && k === 'suppliers') fields = 'contactPerson! phone! website address'
  if (quote && supplier) fields = fields.replace('supplier!', '')
  if (pr && user.department && !allowed(user, 'A')) fields = fields.replace('department!', '')
  const initialFields = fields
  const [values, set] = useState(() =>
    edit
      ? convert(initialFields, row, true)
      : {
          isActive: true,
          priority: 'medium',
          ...(pr || ['products', 'budgets'].includes(k) ? { currency: 'INR' } : {}),
          ...(pr && user.department ? { department: user.department } : {}),
          ...Object.fromEntries(
            ['purchaseRequest', 'selectedQuotation', 'purchaseOrder', 'invoice']
              .filter((key) => /^[a-f0-9]{24}$/i.test(params.get(key)))
              .map((key) => [key, params.get(key)]),
          ),
        },
  )
  if (k === 'users')
    fields = fields
      .split(' ')
      .filter((a) => ((values.role || row?.role) === 'supplier' ? a !== 'department' : a !== 'supplier'))
      .join(' ')
  const linked = order && !edit && !!values.selectedQuotation
  if (linked) fields = fields.replace('supplier', '').replace('shippingChargesPaise', '')
  const [manual, update] = useState(
    () =>
      row?.items?.map((item) => ({
        ...convert(schema.lines, item, true),
        product: item.product,
        description: item.description || item.nameSnapshot,
      })) || null,
  )
  const source = payment
    ? 'invoice'
    : receipt || invoice
      ? 'purchaseOrder'
      : pr || supplier
        ? null
        : quote || order
          ? 'purchaseRequest'
          : null
  const parent = source && id(values[source])
  const q = useRead(
    !edit && parent
      ? { invoice: 'invoices', purchaseOrder: 'purchase-orders', purchaseRequest: 'purchase-requests' }[
          source
        ] +
          '/' +
          parent
      : null,
  )
  const record = q.data,
    currency = values.currency || record?.currency || row?.currency || 'INR'
  const v = {
    ...(record && payment ? { amountPaise: decimal(record.outstandingAmountPaise) } : {}),
    ...(record && invoice ? { shippingChargesPaise: decimal(record.shippingChargesPaise) } : {}),
    ...values,
  }
  const lines =
    manual ||
    (record?.items
      ? record.items.map((r) => {
          const delivered = r.deliveredQuantity || 0
          return {
            product: r.product,
            description: r.nameSnapshot || r.description,
            quantity: invoice ? delivered || r.quantity : r.quantity,
            unitPricePaise: decimal(r.unitPricePaise ?? r.estimatedUnitPricePaise),
            unitOfMeasurement: r.unitOfMeasurement,
            gstRate: r.gstRate,
            discountPaise: decimal(r.discountPaise),
            ordered: r.quantity,
            delivered,
            remaining: Number((r.quantity - delivered).toFixed(3)),
            acceptedQuantity: 0,
            rejectedQuantity: 0,
            receivedQuantity: 0,
          }
        })
      : [{ quantity: 1 }])
  const [dirty, mark] = useState(false),
    saved = useRef(false),
    [confirm, ask] = useState(false)
  const blocker = useBlocker(() => dirty && !saved.current)
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const { busy, error, save } = useSave()
  function change(key, x) {
    mark(true)
    if (key === source) {
      update(null)
      set((old) => {
        const next = { ...old }
        delete next.amountPaise
        delete next.shippingChargesPaise
        return next
      })
    }
    set((old) => ({
      ...old,
      [key]: x,
      ...(key === 'purchaseRequest' ? { selectedQuotation: '' } : {}),
      ...(key === 'role' ? { supplier: '', department: '' } : {}),
    }))
  }
  function submit() {
    ask(false)
    save(
      () => {
        const body = convert(fields, v)
        if (edit)
          for (const key of ['department', 'manager'])
            if (row[key] && v[key] === '' && fields.split(' ').includes(key)) body[key] = null
        if (order && !edit && !linked && !body.supplier)
          throw Error('Choose a supplier or a selected quotation.')
        if (schema.lines && !linked) {
          body.items = lines
            .map((r) => {
              const item = convert(schema.lines, r)
              if (r.product) item.product = id(r.product)
              if (order && edit) {
                const original = row.items.find(
                  (x) => id(x.product) === id(r.product) && x.nameSnapshot === r.description,
                )
                if (original)
                  Object.assign(item, {
                    skuSnapshot: original.skuSnapshot,
                    descriptionSnapshot: original.descriptionSnapshot,
                    hsnSacCodeSnapshot: original.hsnSacCodeSnapshot,
                  })
              }
              if (receipt && item.acceptedQuantity > r.remaining)
                throw Error('Accepted quantity exceeds the remaining order.')
              if (
                pr &&
                !item.product &&
                (!item.description || item.estimatedUnitPricePaise === undefined)
              )
                throw Error('Choose a product or enter a description and estimated price.')
              return item
            })
            .filter((r) => !receipt || r.receivedQuantity > 0)
          if (!body.items.length) throw Error('Enter the quantities received for this delivery.')
        }
        if (payment && (body.amountPaise <= 0 || body.amountPaise > record.outstandingAmountPaise))
          throw Error('Enter a payment within the outstanding balance.')
        return {
          url: k + (edit ? '/' + row._id : ''),
          method: edit ? 'patch' : 'post',
          data: attachment(body),
          keyed: !edit && (payment || pr || order || receipt),
        }
      },
      (data) => {
        saved.current = true
        mark(false)
        const created = pr
          ? data.purchaseRequest
          : receipt
            ? data.goodsReceipt
            : payment
              ? data.payment
              : data
        go(path(k, created._id), { replace: true, state: { warnings: data.duplicateWarnings } })
      },
    )
  }
  const title = payment ? 'Record payment' : (edit ? 'Edit ' : 'New ') + m.single
  const action = payment
    ? title
    : edit
      ? 'Save changes'
      : receipt
        ? 'Record receipt'
        : quote && !supplier
          ? 'Submit quotation'
          : invoice && supplier
            ? 'Submit invoice'
            : schema.lines
              ? 'Save draft'
              : 'Create ' + m.single
  return (
    <form
      className="stack editor"
      onSubmit={(e) => {
        e.preventDefault()
        if (receipt || payment || edit || (invoice && supplier) || (quote && !supplier)) ask(true)
        else submit()
      }}
    >
      <div>
        <h1>{title}</h1>
        <small>Fields marked * are required.</small>
      </div>
      {payment && <p className="notice">Record an external payment. No funds will be transferred.</p>}
      {order && !edit && (
        <p>Choose an approved request, then a selected quotation or a supplier and manual prices.</p>
      )}
      {supplier && quote && !edit && (
        <p>Enter the request ID shared by procurement and use the exact item descriptions.</p>
      )}
      {pr && user.department && <p>Department · {name(user.department)}</p>}
      <fieldset disabled={busy} className="panel grid2">
        <Fields
          resource={k}
          fields={fields}
          values={v}
          currency={currency}
          set={change}
          options={{
            'purchase-requests': { status: 'approved' },
            quotations: { status: 'selected', purchaseRequest: id(v.purchaseRequest) || undefined },
            products: { isActive: true },
            suppliers: { status: 'active' },
          }}
        />
      </fieldset>
      {parent && !edit && (
        <State query={q}>
          {record && (
            <div className="panel stack">
              <h2>{name(record)}</h2>
              {payment ? (
                <p>Outstanding · {money(record.outstandingAmountPaise, currency)}</p>
              ) : (
                <p>
                  {record.title || name(record.supplier)} · {record.items.length} items ·{' '}
                  {money(record.estimatedTotalPaise ?? record.grandTotalPaise, record.currency)}
                </p>
              )}
            </div>
          )}
        </State>
      )}
      {linked && (
        <p className="notice">The selected quotation supplies the prices, freight and supplier.</p>
      )}
      {schema.lines && !linked && (!(receipt || invoice) || record || edit) && (
        <Lines
          resource={k}
          fields={schema.lines}
          lines={lines}
          currency={currency}
          change={(x) => {
            mark(true)
            update(x)
          }}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row justify-end">
        <Button to={path(k, row?._id)}>Cancel</Button>
        <Button primary type="submit" busy={busy} disabled={!!source && !edit && !record}>
          {action}
        </Button>
      </div>
      {confirm && (
        <Confirm title={action} close={() => ask(false)} submit={submit}>
          <p>
            {payment
              ? 'Record ' +
                currency +
                ' ' +
                v.amountPaise +
                ' against ' +
                name(record) +
                '? Check the payment amount and reference before continuing.'
              : receipt
                ? 'Accepted quantities will update inventory and delivery progress.'
                : 'Confirm the information you entered before saving.'}
          </p>
        </Confirm>
      )}
      {blocker.state === 'blocked' && (
        <Confirm
          title="Discard changes?"
          action="Discard"
          danger
          close={() => blocker.reset()}
          submit={() => blocker.proceed()}
        >
          <p>Changes to this form will be lost.</p>
        </Confirm>
      )}
    </form>
  )
}
