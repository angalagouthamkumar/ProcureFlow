import { useState } from 'react'
import { useRead } from '../../redux/store'
import useDebounce from '../../hooks/useDebounce'
import { id, name, human } from '../../utils/helpers'
import Input from './Input'
import Button from './Button'
export default function Select({
  label,
  required,
  value = '',
  onChange,
  resource,
  params = {},
  multiple = false,
  field,
}) {
  const [search, set] = useState(''),
    [page, turn] = useState(1),
    query = useDebounce(search)
  const q = useRead(resource, { ...params, search: query || undefined, page, limit: 25 })
  const records = q.data || [],
    current = multiple ? value || [] : value ? [value] : []
  const options = [...records, ...current.filter((x) => !records.some((r) => id(x) === id(r)))]
  function toggle(v) {
    onChange(multiple ? [...current, v] : v)
  }
  return (
    <div className="stack gap-1!">
      <Input label={label} required={required}>
        <select
          name={field}
          required={required && !current.length}
          value={multiple ? '' : id(value)}
          onChange={(e) => {
            const picked = options.find((x) => id(x) === e.target.value)
            if (picked || !multiple) toggle(picked || '')
          }}
        >
          <option value="">
            {q.isFetching
              ? 'Loading…'
              : records.length
                ? 'Select ' + label.toLowerCase()
                : 'No matching records'}
          </option>
          {options.map((x) => (
            <option
              key={id(x)}
              value={id(x)}
              disabled={multiple && current.some((r) => id(r) === id(x))}
            >
              {name(x)}
              {x.title ? ' · ' + x.title : ''}
              {x.sku ? ' · ' + x.sku : ''}
              {x.supplierInvoiceNumber ? ' · ' + x.supplierInvoiceNumber : ''}
              {x.status ? ' · ' + human(x.status) : ''}
            </option>
          ))}
        </select>
      </Input>
      {multiple &&
        current.map((x) => (
          <button type="button" key={id(x)} onClick={() => onChange(current.filter((r) => r !== x))}>
            {name(x)} ×
          </button>
        ))}
      {q.isError && (
        <button type="button" className="danger" onClick={() => q.refetch()}>
          {q.error.message} Retry
        </button>
      )}
      {(search || page > 1 || q.page?.totalPages > 1) && (
        <div className="row">
          <input
            aria-label={'Find ' + label}
            type="search"
            placeholder="Filter choices"
            value={search}
            onChange={(e) => {
              set(e.target.value)
              turn(1)
            }}
          />
          {page > 1 && <Button onClick={() => turn(page - 1)}>Previous</Button>}
          {q.page?.hasNextPage && <Button onClick={() => turn(page + 1)}>More choices</Button>}
        </div>
      )}
    </div>
  )
}
