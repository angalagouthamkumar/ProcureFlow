import {
  forms,
  choices,
  refs,
  dates,
  numbers,
  names,
  checks,
  address,
  destination,
} from '../../utils/constants'
import { human } from '../../utils/helpers'
import useAuth from '../../hooks/useAuth'
import { allowed } from '../../utils/permissions'
import { modules } from '../../services/resources'
import Input from '../common/Input'
import Select from '../common/Select'
export default function Fields({
  fields,
  resource,
  values,
  set,
  filters = false,
  currency = 'INR',
  options = {},
}) {
  const user = useAuth()
  return fields
    .split(' ')
    .filter(Boolean)
    .map((spec) => {
      const required = spec.endsWith('!'),
        k = spec.replace('!', ''),
        value = values[k] ?? '',
        money = k.endsWith('Paise'),
        label = (names[k] || human(k)) + (money ? ' (' + currency + ')' : '')
      const update = (v) => set(k, v),
        props = { required, value, name: k, onChange: (e) => update(e.target.value) }
      const list =
        options[k] ||
        choices[k] ||
        (k === 'status' ? forms[resource]?.statuses : null) ||
        (filters && ['isRead', 'isActive'].includes(k) ? 'true false' : null)
      const ref = refs[k]
      if (['address', 'billingAddressSnapshot', 'deliveryAddressSnapshot'].includes(k))
        return (
          <fieldset key={k} className="grid2 wide groupbox">
            <legend>{human(k).replace(' snapshot', '')}</legend>
            <Fields
              fields={k === 'address' ? address : destination}
              resource={resource}
              values={value || {}}
              set={(a, b) => update({ ...value, [a]: b })}
            />
          </fieldset>
        )
      if (k === 'document')
        return (
          <Input
            key={k}
            label={label}
            type="file"
            accept=".pdf,application/pdf"
            onChange={(e) => update(e.target.files[0])}
          />
        )
      if (list)
        return (
          <Input key={k} label={label} required={required}>
            <select {...props}>
              <option value="">{filters ? 'All' : 'Select'}</option>
              {list.split(' ').map((v) => (
                <option key={v} value={v}>
                  {k === 'currency' ? v : v === 'true' ? 'Yes' : v === 'false' ? 'No' : human(v)}
                </option>
              ))}
            </select>
          </Input>
        )
      if (ref && allowed(user, modules[ref].read))
        return (
          <Select
            key={k}
            resource={ref}
            field={k}
            label={label}
            multiple={k === 'preferredSuppliers'}
            required={required}
            value={value}
            onChange={update}
            params={options[ref] || {}}
          />
        )
      if (checks.includes(k))
        return (
          <label className="row" key={k}>
            <input
              type="checkbox"
              name={k}
              checked={!!value}
              onChange={(e) => update(e.target.checked)}
            />
            {label}
          </label>
        )
      if (
        [
          'businessJustification',
          'notes',
          'reason',
          'comments',
          'inspectionSummary',
          'overrideReason',
          'exceptionReason',
          'remarks',
        ].includes(k)
      )
        return (
          <Input key={k} label={label} required={required} wide>
            <textarea rows={2} {...props} />
          </Input>
        )
      const type = dates.test(k)
        ? 'date'
        : numbers.includes(k)
          ? 'number'
          : k === 'email'
            ? 'email'
            : /password/i.test(k)
              ? 'password'
              : 'text'
      return (
        <Input
          key={k}
          label={label + (ref ? ' ID' : '')}
          {...props}
          type={type}
          step={type === 'number' ? 'any' : undefined}
          min={type === 'number' && k !== 'quantityDelta' ? (k === 'quantity' ? 0.001 : 0) : undefined}
          inputMode={money ? 'decimal' : undefined}
          pattern={money ? '[0-9]+([.][0-9]{1,2})?' : ref ? '[0-9a-fA-F]{24}' : undefined}
          title={
            money ? 'Use up to two decimal places' : ref ? 'Use a 24-character record ID' : undefined
          }
          autoComplete={type === 'password' ? 'new-password' : undefined}
        />
      )
    })
}
