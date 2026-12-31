import { Outlet } from 'react-router-dom'
import { ClipboardCheck, PackageCheck, ReceiptText } from 'lucide-react'
import Brand from '../components/common/Brand'
export default function AuthLayout() {
  return (
    <main className="auth">
      <section>
        <div className="stack">
          <Brand />
          <Outlet />
        </div>
      </section>
      <aside>
        <h2>Follow each purchase from start to finish.</h2>
        <ol>
          <li>
            <ClipboardCheck />
            Review requests and check budgets
          </li>
          <li>
            <PackageCheck />
            Track orders and deliveries
          </li>
          <li>
            <ReceiptText />
            Match invoices and record payments
          </li>
        </ol>
      </aside>
    </main>
  )
}
