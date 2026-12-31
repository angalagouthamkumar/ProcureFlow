import { refs, numbers, dates, destination, address } from './constants'
import { decimal, toPaise } from './formatCurrency'
import { id, human } from './helpers'
export function convert(fields, values, editing = false) {
  const out = {}
  for (const spec of fields.split(' ').filter(Boolean)) {
    const k = spec.replace('!', ''),
      v = values[k]
    if (v == null || v === '') {
      if (spec.endsWith('!') && !editing) throw Error(human(k) + ' is required.')
      continue
    }
    if (k.endsWith('Paise')) out[k] = editing ? decimal(v) : toPaise(v)
    else if (k === 'preferredSuppliers') out[k] = editing ? v : v.map(id)
    else if (k === 'categories')
      out[k] = editing
        ? v.join(', ')
        : v
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
    else if (k === 'address' || k.endsWith('AddressSnapshot'))
      out[k] = convert(k === 'address' ? address : destination, v, editing)
    else if (refs[k]) out[k] = editing ? v : id(v)
    else if (numbers.includes(k)) out[k] = Number(v)
    else if (dates.test(k)) out[k] = String(v).slice(0, 10)
    else out[k] = v
  }
  return out
}
export function attachment(body) {
  if (!body.document) return body
  if (body.document.type !== 'application/pdf' || !body.document.name.toLowerCase().endsWith('.pdf'))
    throw Error('Choose a PDF file.')
  const data = new FormData()
  for (const [k, v] of Object.entries(body)) data.append(k, k === 'items' ? JSON.stringify(v) : v)
  return data
}
