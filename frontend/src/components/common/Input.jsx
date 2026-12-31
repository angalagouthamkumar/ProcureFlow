export default function Input({ label, children, wide, ...props }) {
  return (
    <label className={'field ' + (wide ? 'wide' : '')}>
      <span>
        {label}
        {props.required ? ' *' : ''}
      </span>
      {children || <input {...props} />}
    </label>
  )
}
