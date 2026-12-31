
<div align="center">

<h1>ProcureFlow</h1>

<h3>Smart Procurement & Purchase Order Management System</h3>

A full stack procurement management platform designed to simplify purchasing, supplier management, inventory operations and financial workflows within an organization.

<img src="https://img.shields.io/badge/React-Frontend-61DAFB?logo=react&logoColor=white" alt="React">
<img src="https://img.shields.io/badge/Node.js-Backend-339933?logo=node.js&logoColor=white" alt="Node.js">
<img src="https://img.shields.io/badge/Express.js-API-000000?logo=express" alt="Express">
<img src="https://img.shields.io/badge/MongoDB-Database-47A248?logo=mongodb&logoColor=white" alt="MongoDB">
<img src="https://img.shields.io/badge/Redux-Toolkit-764ABC?logo=redux&logoColor=white" alt="Redux">
<img src="https://img.shields.io/badge/Tailwind-CSS-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS">

</div>

<h2>Overview</h2>

ProcureFlow is a procurement and purchase order management application built using the MERN stack. It brings purchasing, supplier evaluation, departmental approvals, inventory tracking, invoice verification and financial management into a single workspace.

The application follows the complete procurement lifecycle, beginning with an employee's purchase request and ending with invoice settlement, inventory reconciliation and financial reporting.

Each user receives a dedicated workspace based on their organizational role, responsibilities and access permissions.

<h2>Problem Statement</h2>

Organizations often manage procurement through spreadsheets, emails, paper documents and disconnected applications. This makes it difficult to track purchase requests, compare suppliers, monitor departmental budgets and verify financial transactions.

Manual procurement processes can also result in duplicate purchases, approval delays, incorrect invoices, inventory discrepancies and limited visibility into organizational spending.

ProcureFlow addresses these challenges by connecting procurement activities through a structured, centralized application with defined approval workflows and traceable records.

<h2>Key Features</h2>

<table>
<tr><th>Module</th><th>Functionality</th></tr>
<tr><td>Authentication</td><td>Secure login, JWT authentication, password management and session restoration.</td></tr>
<tr><td>User Management</td><td>User administration, role assignment and account status management.</td></tr>
<tr><td>Department Management</td><td>Organizational departments and departmental purchasing responsibilities.</td></tr>
<tr><td>Supplier Management</td><td>Supplier records, performance tracking and quotation management.</td></tr>
<tr><td>Product Management</td><td>Centralized product catalogue and purchasing information.</td></tr>
<tr><td>Purchase Requests</td><td>Request creation, submission, approval and rejection.</td></tr>
<tr><td>Smart Recommendations</td><td>Supplier evaluation and quotation comparison using rule based scoring.</td></tr>
<tr><td>Purchase Orders</td><td>Order generation, approval, supplier confirmation and PDF downloads.</td></tr>
<tr><td>Goods Receipts</td><td>Received quantity verification and inventory updates.</td></tr>
<tr><td>Inventory</td><td>Stock tracking, stock movements and low stock alerts.</td></tr>
<tr><td>Invoice Management</td><td>Invoice submission, verification and three way matching.</td></tr>
<tr><td>Payments</td><td>Partial payments, final settlements and payment reversals.</td></tr>
<tr><td>Budget Management</td><td>Departmental budget allocation, commitment and expenditure tracking.</td></tr>
<tr><td>Analytics</td><td>Spending trends, order statistics and supplier performance.</td></tr>
<tr><td>Notifications</td><td>Workflow notifications and unread notification tracking.</td></tr>
<tr><td>Audit History</td><td>Append only records of important application activities.</td></tr>
<tr><td>Reports</td><td>Procurement reports with CSV and PDF export capabilities.</td></tr>
</table>

<h2>User Roles</h2>

ProcureFlow implements six organizational roles with dedicated dashboards and controlled access to application resources.

<table>
<tr><th>Role</th><th>Responsibilities</th></tr>
<tr><td>Administrator</td><td>Manage users, departments, suppliers, products, system settings and audit records.</td></tr>
<tr><td>Employee</td><td>Create purchase requests, submit requirements and monitor request progress.</td></tr>
<tr><td>Manager</td><td>Review departmental purchase requests, approve or reject requests and monitor budgets.</td></tr>
<tr><td>Procurement Officer</td><td>Compare quotations, evaluate suppliers, generate purchase orders and coordinate receiving.</td></tr>
<tr><td>Supplier</td><td>Submit quotations, review assigned orders, confirm orders and update shipment information.</td></tr>
<tr><td>Finance Officer</td><td>Review invoices, verify matching results, record payments and monitor financial records.</td></tr>
</table>

<h2>Procurement Workflow</h2>

```mermaid
flowchart TD
    A[Employee creates purchase request] --> B[Manager reviews request]
    B --> C{Approved?}
    C -->|No| D[Request rejected]
    C -->|Yes| E[Supplier quotations]
    E --> F[Quotation comparison]
    F --> G[Supplier selection]
    G --> H[Purchase order creation]
    H --> I[Purchase order approval]
    I --> J[Supplier confirmation]
    J --> K[Shipment]
    K --> L[Goods receipt]
    L --> M[Inventory update]
    M --> N[Invoice submission]
    N --> O[Three way matching]
    O --> P{Invoice verified?}
    P -->|No| Q[Discrepancy review]
    P -->|Yes| R[Finance approval]
    R --> S[Payment recording]
    S --> T[Order completion]
    T --> U[Reports and audit history]
```

<h2>System Architecture</h2>

ProcureFlow uses a modular client and server architecture. The frontend handles presentation, navigation and application state, while the backend manages authentication, authorization, business rules, financial calculations and database operations.

```mermaid
flowchart TD
    A[Application Users] --> B[React Frontend]
    B --> C[Redux Toolkit and RTK Query]
    C --> D[Axios HTTP Client]
    D --> E[Express REST API]
    E --> F[Authentication and Authorization]
    F --> G[Request Validation]
    G --> H[Controllers]
    H --> I[Business Services]
    I --> J[Mongoose Models]
    J --> K[(MongoDB)]
    I --> L[PDF and Report Generation]
    I --> M[Notification Service]
    I --> N[Audit Service]
    I --> O[Private Document Storage]
```

<h2>Technology Stack</h2>

<table>
<tr><th>Category</th><th>Technologies</th></tr>
<tr><td>Frontend</td><td>React.js, Vite, JavaScript</td></tr>
<tr><td>Styling</td><td>Tailwind CSS, CSS, centralized design tokens</td></tr>
<tr><td>State Management</td><td>Redux Toolkit, RTK Query</td></tr>
<tr><td>Data Visualization</td><td>Recharts</td></tr>
<tr><td>HTTP Client</td><td>Axios</td></tr>
<tr><td>Backend</td><td>Node.js 24, Express.js 5</td></tr>
<tr><td>Database</td><td>MongoDB, Mongoose 9</td></tr>
<tr><td>Authentication</td><td>JSON Web Tokens, bcryptjs</td></tr>
<tr><td>Validation</td><td>express-validator</td></tr>
<tr><td>Security</td><td>Helmet, CORS, rate limiting, RBAC</td></tr>
<tr><td>Testing</td><td>Node.js test runner, frontend unit tests and browser integration tests</td></tr>
<tr><td>Version Control</td><td>Git, GitHub</td></tr>
</table>

<h2>Smart Supplier Recommendations</h2>

The supplier recommendation module assists procurement officers in evaluating competing quotations before generating purchase orders.

Rather than selecting suppliers solely on quoted prices, the application uses structured evaluation and recommendation scoring to support purchasing decisions.

Procurement officers can compare quotations and review recommendations before making the final supplier selection.

The recommendation system is rule based and does not depend on external artificial intelligence services.

<h2>Three Way Invoice Matching</h2>

Three way matching verifies the relationship between three important procurement documents.

<table>
<tr><th>Document</th><th>Purpose</th></tr>
<tr><td>Purchase Order</td><td>Defines the approved products, quantities and purchasing amounts.</td></tr>
<tr><td>Goods Receipt</td><td>Records the products and quantities actually received.</td></tr>
<tr><td>Supplier Invoice</td><td>Records the amount requested by the supplier.</td></tr>
</table>

```mermaid
flowchart TD
    A[Purchase Order] --> D[Invoice Matching]
    B[Goods Receipt] --> D
    C[Supplier Invoice] --> D
    D --> E{Documents Match?}
    E -->|Yes| F[Finance Review]
    E -->|No| G[Discrepancy Resolution]
    F --> H[Payment Recording]
```

This process helps identify discrepancies before financial settlement and reduces the risk of recording incorrect payments.

<h2>Financial Management</h2>

Financial accuracy is maintained by storing monetary values as integer minor units rather than floating point numbers.

For INR transactions, monetary values are represented in paise.

<table>
<tr><th>Transaction</th><th>Stored Value</th></tr>
<tr><td>₹1.00</td><td>100 paise</td></tr>
<tr><td>₹1,000.00</td><td>100000 paise</td></tr>
<tr><td>₹2,360.00</td><td>236000 paise</td></tr>
</table>

Intermediate financial calculations use BigInt arithmetic with explicit rounding rules.

MongoDB transactions protect related operations involving departmental budgets, purchase orders, inventory movements and payment records.

The payment module records externally completed financial settlements. It does not initiate bank transfers or process online payments.

<h2>Database Design</h2>

The application uses 16 Mongoose models to manage organizational records, procurement documents, financial transactions and operational history.

<table>
<tr><th>Category</th><th>Models</th></tr>
<tr><td>Organization</td><td>User, Department</td></tr>
<tr><td>Master Data</td><td>Supplier, Product</td></tr>
<tr><td>Procurement</td><td>PurchaseRequest, Quotation, PurchaseOrder</td></tr>
<tr><td>Inventory</td><td>GoodsReceipt, Inventory, StockMovement</td></tr>
<tr><td>Finance</td><td>Invoice, Payment, Budget</td></tr>
<tr><td>System</td><td>Notification, AuditLog, IdempotencyKey</td></tr>
</table>

The database layer uses schema validation, references, indexes, timestamps and transaction boundaries to maintain data consistency.

<h2>Security</h2>

<table>
<tr><th>Security Control</th><th>Implementation</th></tr>
<tr><td>Authentication</td><td>Signed JWT access tokens with expiration validation.</td></tr>
<tr><td>Password Protection</td><td>Passwords are hashed using bcrypt.</td></tr>
<tr><td>Authorization</td><td>Role based access control and resource permission checks.</td></tr>
<tr><td>Session Security</td><td>Token invalidation after relevant account and password changes.</td></tr>
<tr><td>Input Validation</td><td>Server side request validation and payload allowlisting.</td></tr>
<tr><td>Injection Protection</td><td>Guards against unsafe MongoDB query operators and payload keys.</td></tr>
<tr><td>HTTP Security</td><td>Helmet security headers and controlled CORS configuration.</td></tr>
<tr><td>Rate Limiting</td><td>Request limits for authentication and application endpoints.</td></tr>
<tr><td>Document Access</td><td>Authenticated access to private procurement documents.</td></tr>
<tr><td>Audit Records</td><td>Append only activity records with sensitive information redaction.</td></tr>
<tr><td>Environment Security</td><td>Application credentials and secrets managed through environment variables.</td></tr>
</table>

<h2>User Interface</h2>

The frontend follows a consistent visual system built around clarity, accessibility and practical business workflows.

The interface uses Instrument Sans and JetBrains Mono typography, a blue and white color palette, reusable components and centralized design tokens.

Application layouts support desktop, tablet and mobile devices.

<table>
<tr><th>Interface Area</th><th>Implementation</th></tr>
<tr><td>Navigation</td><td>Collapsible sidebar and responsive mobile navigation.</td></tr>
<tr><td>Dashboards</td><td>Role specific metrics, charts and recent activity.</td></tr>
<tr><td>Data Tables</td><td>Search, filtering, sorting and pagination.</td></tr>
<tr><td>Forms</td><td>Reusable inputs, validation and submission feedback.</td></tr>
<tr><td>Feedback</td><td>Loading indicators, empty states, error messages and confirmations.</td></tr>
<tr><td>Accessibility</td><td>Keyboard navigation, focus management and accessible dialogs.</td></tr>
</table>

<h2>Project Structure</h2>

```text
ProcureFlow/
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── tests/
│   ├── uploads/
│   ├── utils/
│   ├── validators/
│   ├── app.js
│   ├── server.js
│   ├── package.json
│   └── .env.example
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── redux/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── styles/
│   │   └── utils/
│   ├── package.json
│   └── vite.config.js
│
├── .gitignore
└── README.md
```

<h2>Getting Started</h2>

<h3>Prerequisites</h3>

<ol>
<li>Node.js version 24 or later</li>
<li>npm</li>
<li>MongoDB Atlas or a local MongoDB replica set</li>
<li>Git</li>
</ol>

A MongoDB replica set or sharded cluster is required for transactional procurement workflows.

<h3>Clone the Repository</h3>

```bash
git clone https://github.com/angalagouthamkumar/ProcureFlow.git
cd ProcureFlow
```

<h3>Backend Setup</h3>

```bash
cd backend
npm ci
cp .env.example .env
```

Configure the environment variables using the provided `.env.example` file. Supply a valid MongoDB connection string, a secure JWT secret and the permitted frontend origin.

For local development, configure the backend to use port 5001.

```bash
npm run dev
```

Backend API:

```text
http://localhost:5001/api/v1
```

Health endpoint:

```text
http://localhost:5001/api/health
```

<h3>Frontend Setup</h3>

Open another terminal from the project root.

```bash
cd frontend
npm ci
```

Configure the frontend environment using its environment template and set the API base URL to match the running backend.

```text
http://localhost:5001/api/v1
```

Start the development server.

```bash
npm run dev
```

Open the application at:

http://localhost:5173

<h3>Account Provisioning</h3>

Public registration is disabled by default. Users are provisioned through the administrator workspace.

For an initial local development environment, use the provided development seed script with secure credentials.

```bash
cd backend

ALLOW_DEV_SEED=true \
SEED_ADMIN_EMAIL='admin@example.com' \
SEED_ADMIN_PASSWORD='YOUR_STRONG_PASSWORD' \
SEED_DEFAULT_USER_PASSWORD='YOUR_DEMO_PASSWORD' \
npm run seed
```

Replace the example passwords before running the command.

Development seeding must not be used against a production database. The seed script does not overwrite an existing administrator account.

<h2>REST API</h2>

The backend exposes 107 REST API operations, including 105 application operations and two system endpoints.

All application endpoints are organized under the `/api/v1` namespace.

<table>
<tr><th>Module</th><th>Operations</th></tr>
<tr><td>Authentication</td><td>Login, account information and password management.</td></tr>
<tr><td>Users</td><td>User creation, retrieval, updates and access management.</td></tr>
<tr><td>Departments</td><td>Department administration.</td></tr>
<tr><td>Suppliers</td><td>Supplier records and status management.</td></tr>
<tr><td>Products</td><td>Product catalogue management.</td></tr>
<tr><td>Purchase Requests</td><td>Request creation, submission and approval workflows.</td></tr>
<tr><td>Quotations</td><td>Quotation management, comparison and selection.</td></tr>
<tr><td>Purchase Orders</td><td>Order generation, approval and fulfillment.</td></tr>
<tr><td>Goods Receipts</td><td>Receiving and quantity verification.</td></tr>
<tr><td>Inventory</td><td>Stock records and movement tracking.</td></tr>
<tr><td>Invoices</td><td>Invoice management and matching.</td></tr>
<tr><td>Payments</td><td>Settlement recording and reversals.</td></tr>
<tr><td>Budgets</td><td>Budget allocation and expenditure tracking.</td></tr>
<tr><td>Notifications</td><td>Notification retrieval and read status management.</td></tr>
<tr><td>Dashboard</td><td>Operational and financial metrics.</td></tr>
<tr><td>Reports</td><td>Report generation and document exports.</td></tr>
<tr><td>Audit Logs</td><td>Authorized access to activity history.</td></tr>
</table>

<h2>Testing and Verification</h2>

The following results were recorded during application development on 31 December 2026.

<table>
<tr><th>Verification</th><th>Result</th></tr>
<tr><td>Backend automated tests</td><td>24 of 24 passed</td></tr>
<tr><td>Frontend unit tests</td><td>8 of 8 passed</td></tr>
<tr><td>Chrome procurement workflow</td><td>Passed</td></tr>
<tr><td>Frontend production build</td><td>Passed</td></tr>
<tr><td>Frontend lint checks</td><td>0 reported warnings or errors</td></tr>
<tr><td>Automated accessibility checks</td><td>0 findings on sampled screens</td></tr>
<tr><td>Responsive viewport testing</td><td>320px to 1920px</td></tr>
</table>

The browser integration workflow covered all six organizational roles, beginning with purchase request creation and ending with financial settlement and order completion.

<h3>Run Backend Tests</h3>

```bash
cd backend
npm test
```

<h3>Run Frontend Verification</h3>

```bash
cd frontend
npm test
npm run lint
npm run build
npm run e2e
```

<h2>Verified Financial Workflow</h2>

The browser integration test included a complete purchase order settlement with partial and final payments.

<table>
<tr><th>Transaction</th><th>Amount</th></tr>
<tr><td>Purchase order total</td><td>₹2,360.00</td></tr>
<tr><td>Partial payment</td><td>₹1,000.00</td></tr>
<tr><td>Remaining balance</td><td>₹1,360.00</td></tr>
<tr><td>Final payment</td><td>₹1,360.00</td></tr>
<tr><td>Outstanding balance</td><td>₹0.00</td></tr>
</table>

<h2>Current Limitations</h2>

<ol>
<li>Payments record external settlements rather than initiating actual fund transfers.</li>
<li>Public registration is disabled by default.</li>
<li>Automated password recovery is not currently available.</li>
<li>Dashboard monetary aggregates assume INR.</li>
<li>Distributed rate limiting requires additional infrastructure.</li>
<li>Manager resource scoping requires further review.</li>
<li>Full cross browser compatibility and independent security auditing remain pending.</li>
<li>Not every API operation and permission combination has individual browser test coverage.</li>
</ol>

<h2>Future Enhancements</h2>

<ol>
<li>Email notifications and secure password recovery.</li>
<li>Supplier discovery and onboarding improvements.</li>
<li>Demand forecasting and predictive inventory analytics.</li>
<li>Multi currency financial reporting.</li>
<li>Cloud based private document storage.</li>
<li>Advanced supplier performance analytics.</li>
<li>Distributed caching and rate limiting using Redis.</li>
<li>Continuous integration and automated deployment pipelines.</li>
<li>Expanded browser testing and security verification.</li>
</ol>

<h2>Developer</h2>

<strong>Goutham Kumar</strong>

Computer Science and Engineering

Full Stack Development | Software Engineering

<table>
<tr>
<td>GitHub</td>
<td><a href="https://github.com/angalagouthamkumar">angalagouthamkumar</a></td>
</tr>
<tr>
<td>Portfolio</td>
<td><a href="https://goouthamkumar.in">goouthamkumar.in</a></td>
</tr>
</table>

<hr>

<div align="center">

<strong>ProcureFlow</strong>

From purchase request to financial settlement, in one connected workspace.

Developed by Goutham Kumar.

</div>
