import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  ClipboardList,
  ListChecks,
  Truck,
  Package,
  FileSpreadsheet,
  ShoppingBag,
  PackageCheck,
  Boxes,
  Wallet,
  ReceiptText,
  CreditCard,
  Users,
  Building2,
  ScrollText,
  ChartNoAxesCombined,
  Settings,
  PanelLeft,
} from 'lucide-react'
import Brand from './Brand'
import { modules } from '../../services/resources'
import { allowed } from '../../utils/permissions'
import useAuth from '../../hooks/useAuth'
const groups = {
  Workspace: { dashboard: LayoutDashboard, 'purchase-requests': ClipboardList, approvals: ListChecks },
  Procurement: {
    suppliers: Truck,
    products: Package,
    quotations: FileSpreadsheet,
    'purchase-orders': ShoppingBag,
  },
  Operations: { 'goods-receipts': PackageCheck, inventory: Boxes },
  Finance: { budgets: Wallet, invoices: ReceiptText, payments: CreditCard },
  Administration: {
    users: Users,
    departments: Building2,
    'audit-logs': ScrollText,
    reports: ChartNoAxesCombined,
    settings: Settings,
  },
}
export default function Sidebar({ compact, toggle, close }) {
  const u = useAuth()
  return (
    <div className="rail">
      {!close && <Brand compact={compact} />}
      <nav aria-label="Workspace">
        {Object.entries(groups).map(([group, items]) => {
          const shown = Object.entries(items).filter(([k]) => allowed(u, modules[k].read))
          return shown.length ? (
            <section key={group}>
              {!compact && <h2>{group}</h2>}
              {shown.map(([k, Icon]) => (
                <NavLink
                  key={k}
                  to={k === 'dashboard' ? '/app' : '/app/' + k}
                  end={k === 'dashboard'}
                  aria-label={modules[k].title}
                  title={modules[k].title}
                  onClick={close}
                >
                  <Icon size={18} />
                  {!compact && modules[k].title}
                </NavLink>
              ))}
            </section>
          ) : null
        })}
      </nav>
      {toggle && (
        <button
          className="btn"
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!compact}
          onClick={toggle}
        >
          <PanelLeft size={17} />
          {!compact && 'Collapse'}
        </button>
      )}
    </div>
  )
}
