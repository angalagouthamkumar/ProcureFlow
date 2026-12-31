import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Menu,
  X,
  LayoutDashboard,
  ClipboardList,
  Users,
  Package,
  FileCheck,
  Boxes,
  ChartNoAxesCombined,
  Wallet,
  ReceiptText,
  Bell,
  ShoppingBag,
  CheckCheck,
  Check,
} from 'lucide-react'
import Brand from '../components/common/Brand'
import Button from '../components/common/Button'
import useAuth from '../hooks/useAuth'
const year = new Date().getFullYear()
const features = [
  [
    ClipboardList,
    'Purchase requests',
    'Capture line items and delivery dates together. Check for similar requests before submitting.',
  ],
  [
    FileCheck,
    'Approvals',
    'Review urgent requests alongside department funds and keep a history of each decision.',
  ],
  [
    Users,
    'Supplier comparison',
    'Compare pricing and lead times with delivery history and clear scoring explanations.',
  ],
  [
    ShoppingBag,
    'Purchase orders',
    'Turn a selected quote into an order with tax, delivery terms and a downloadable PDF.',
  ],
  [Boxes, 'Inventory', 'Record partial deliveries, separate damaged items and spot low stock.'],
  [
    ReceiptText,
    'Invoice matching',
    'Check supplier invoices against orders and accepted goods before recording payment.',
  ],
  [Wallet, 'Budget control', 'See which funds are committed, spent or still available.'],
  [ChartNoAxesCombined, 'Procurement analytics', 'Track monthly spend and export records for review.'],
]
function Preview() {
  return (
    <figure className="preview" aria-label="Illustrative dashboard with sample spending and order data">
      <aside>
        <div className="brand">
          <img alt="" src="/flow.svg" />
          ProcureFlow
        </div>
        {[
          [LayoutDashboard, 'Overview'],
          [ClipboardList, 'Requests'],
          [Users, 'Suppliers'],
          [Package, 'Products'],
          [ShoppingBag, 'Purchase orders'],
          [Boxes, 'Inventory'],
          [ReceiptText, 'Invoices'],
        ].map(([Icon, name]) => (
          <div key={name}>
            <Icon />
            {name}
          </div>
        ))}
      </aside>
      <div className="mock">
        <div className="between">
          <strong>Procurement overview</strong>
          <div className="row">
            <small>Illustrative data</small>
            <Bell />
            <b>AR</b>
          </div>
        </div>
        <div className="samples">
          {[
            [Wallet, 'Total spend', '₹8,42,500'],
            [ShoppingBag, 'Purchase orders', '128'],
            [ClipboardList, 'Pending requests', '16'],
            [Users, 'Active suppliers', '42'],
          ].map(([Icon, title, value]) => (
            <div key={title}>
              <Icon />
              <span>{title}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <div className="plots">
          <div>
            <strong>Spend overview</strong>
            <svg viewBox="0 0 460 145" aria-hidden="true">
              <defs>
                <linearGradient id="wash" x2="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".22" />
                  <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[25, 58, 91, 124].map((y) => (
                <path d={'M0 ' + y + 'h460'} key={y} stroke="var(--line)" strokeDasharray="4" />
              ))}
              <path
                d="M0 106 C50 104 54 45 102 70 S166 110 206 62 S270 21 312 54 S366 73 405 38 L460 9 V134 H0Z"
                fill="url(#wash)"
              />
              <path
                d="M0 106 C50 104 54 45 102 70 S166 110 206 62 S270 21 312 54 S366 73 405 38 L460 9"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
              />
            </svg>
            <div className="between">
              {'Jan Feb Mar Apr May Jun'.split(' ').map((m) => (
                <span key={m}>{m}</span>
              ))}
            </div>
          </div>
          <div>
            <strong>Order status</strong>
            {[
              ['Completed', 76],
              ['In transit', 34],
              ['Pending', 18],
            ].map(([label, n]) => (
              <div key={label}>
                <div className="between">
                  <span>{label}</span>
                  {n}
                </div>
                <progress aria-label={label} max="128" value={n} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </figure>
  )
}
export default function Landing() {
  const [open, set] = useState(false),
    user = useAuth()
  const to = user ? '/app' : '/login'
  return (
    <div
      className="landing"
      id="overview"
      onKeyDown={(e) => {
        if (e.key === 'Escape') set(false)
      }}
    >
      <header className="between wrap">
        <Brand />
        <nav aria-label="Public" className={open ? 'open' : ''} onClick={() => set(false)}>
          <a href="#overview">Overview</a>
          <a href="#features">Features</a>
          <a href="#workflow">How it works</a>
        </nav>
        <div className="row">
          {!user && (
            <Link className="loginLink" to="/login">
              Log in
            </Link>
          )}
          <Button primary to={to}>
            {user ? 'Workspace' : 'Get started'} <ArrowUpRight size={17} />
          </Button>
          <button
            className="icon mobile"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => set(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <section className="hero">
          <div className="wrap">
            <h1>
              Every purchase.
              <br />
              <span>One clear workflow.</span>
            </h1>
            <p>
              Bring requests, approvals, suppliers and orders together. Track every delivery, invoice and
              payment in one workspace.
            </p>
            <div className="row justify-center">
              <Button primary to={to}>
                {user ? 'Open workspace' : 'Get started'} <ArrowRight size={18} />
              </Button>
              <a className="btn" href="#workflow">
                How it works
              </a>
            </div>
            <Preview />
          </div>
        </section>
        <section id="features" className="wrap section">
          <h2>One record from request to receipt.</h2>
          <div className="features">
            {features.map(([Icon, t, d]) => (
              <article key={t}>
                <Icon />
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="workflow">
          <div className="wrap section">
            <h2>How a purchase moves forward</h2>
            <ol>
              {'Request Approve Compare Order Receive Verify Pay'.split(' ').map((step, i) => (
                <li key={step}>
                  {step}
                  {i < 6 ? <ArrowRight /> : <CheckCheck />}
                </li>
              ))}
            </ol>
            <div className="grid2">
              {[
                'Keep supplier records and order history together.',
                'Replace paper handoffs with consistent approvals.',
                'Check spending before committing funds.',
                'See who approved each purchase and when.',
              ].map((t) => (
                <p className="row" key={t}>
                  <Check size={18} />
                  {t}
                </p>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="wrap between">
        <Brand />
        <small>© {year} Smart Procurement & Purchase Order Management System</small>
        <a href="#overview">Overview</a>
        <Link to={to}>{user ? 'Workspace' : 'Log in'}</Link>
      </footer>
    </div>
  )
}
