import { Outlet, useLocation } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import Sidebar from '../components/common/Sidebar'
import Navbar from '../components/common/Navbar'
import Modal from '../components/common/Modal'
export default function DashboardLayout() {
  const [compact, set] = useState(localStorage.getItem('compact') === 'true'),
    [drawer, open] = useState(false),
    main = useRef(),
    { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <div className={'shell ' + (compact ? 'compact' : '')}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <aside className="desktop">
        <Sidebar
          compact={compact}
          toggle={() => {
            localStorage.setItem('compact', String(!compact))
            set(!compact)
          }}
        />
      </aside>
      <div className="min-w-0">
        <Navbar open={() => open(true)} />
        <main id="content" tabIndex={-1} ref={main}>
          <Outlet />
        </main>
      </div>
      {drawer && (
        <Modal className="drawer" title="ProcureFlow" close={() => open(false)}>
          <Sidebar close={() => open(false)} />
        </Modal>
      )}
    </div>
  )
}
