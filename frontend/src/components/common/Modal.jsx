import { createPortal } from 'react-dom'
import { useLayoutEffect, useRef } from 'react'
import { X } from 'lucide-react'
export default function Modal({ title, close, children, busy, className = '' }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const node = ref.current,
      previous = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return createPortal(
    <dialog
      className={className}
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="stack">
        <div className="between">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Close" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
