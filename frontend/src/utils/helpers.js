import { money } from './formatCurrency'
export const id = (x) => x?._id || x?.id || x || ''
export const human = (x) =>
  String(x)
    .replace(/Paise$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\b(gst|sku|hsn|gstin|pan|pdf|id|sac)\b/gi, (c) => c.toUpperCase())
export function name(x) {
  if (!x || typeof x !== 'object') return x
  return (
    x.name ||
    x.companyName ||
    x.orderNumber ||
    x.requestNumber ||
    x.quotationNumber ||
    x.receiptNumber ||
    x.internalInvoiceNumber ||
    x.paymentReference ||
    x.product?.name ||
    x.title ||
    x._id
  )
}
export function show(k, x, c) {
  if (x == null || x === '') return '—'
  if (Array.isArray(x)) return x.map(name).join(', ') || '—'
  if (typeof x === 'object') return name(x) || '—'
  if (typeof x === 'boolean') return x ? 'Yes' : 'No'
  if (k.endsWith('Paise')) return money(x, c)
  if (typeof x === 'string' && /^\d{4}-\d\d-\d\dT/.test(x))
    return new Date(x).toLocaleString('en-IN', {
      dateStyle: 'medium',
      ...(k.endsWith('At') ? { timeStyle: 'short' } : {}),
    })
  return ['role', 'paymentTerms', 'paymentMethod', 'action', 'type'].includes(k) ? human(x) : String(x)
}
export const path = (key, suffix = '') => '/app/' + key + (suffix ? '/' + suffix : '')
