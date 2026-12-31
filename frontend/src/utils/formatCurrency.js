export function toPaise(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value).trim())
  if (!match) throw Error('Enter a nonnegative amount with up to two decimals.')
  const amount = Number(BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0')))
  if (!Number.isSafeInteger(amount)) throw Error('Amount is too large.')
  return amount
}
export function decimal(n) {
  return Number.isSafeInteger(n)
    ? (n < 0 ? '-' : '') +
        String(BigInt(Math.abs(n)) / 100n) +
        '.' +
        String(Math.abs(n) % 100).padStart(2, '0')
    : ''
}
export function money(n, currency = 'INR') {
  if (!Number.isSafeInteger(n)) return '—'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || 'INR',
    minimumFractionDigits: 2,
  }).format(decimal(n))
}
export function estimate(quantity, price) {
  if (!/^\d+(\.\d{1,3})?$/.test(String(quantity)))
    throw Error('Use up to three decimal places for quantity.')
  const [units, part = ''] = String(quantity).split('.')
  const scaled = BigInt(units) * 1000n + BigInt(part.padEnd(3, '0'))
  return Number((scaled * BigInt(toPaise(price)) + 500n) / 1000n)
}
