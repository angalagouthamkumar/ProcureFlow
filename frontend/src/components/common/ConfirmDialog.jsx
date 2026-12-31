import Modal from './Modal'
import Button from './Button'
export default function ConfirmDialog({
  title,
  close,
  busy,
  error,
  submit,
  children,
  action = title,
  danger = false,
}) {
  return (
    <Modal title={title} busy={busy} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          e.stopPropagation()
          submit()
        }}
      >
        {children}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row justify-end">
          <Button disabled={busy} onClick={close}>
            Back
          </Button>
          <Button type="submit" busy={busy} primary={!danger} danger={danger}>
            {action}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
