# Mwalida Hub

**Tagline:** *Your Generator. Your Schedule. Your Bill.*

Mwalida Hub is a complete, interactive frontend web application built with **HTML5, CSS3, and Vanilla JavaScript** for managing private neighborhood electricity generators (*Mwalida*) and their household subscribers in Kurdistan, Iraq.

## Key Features

- **Modern Bento-Grid SaaS Interface:** Warm cream-to-gold gradient canvas in Light Mode (`24px` card corners, dark charcoal priority cards, gold/emerald highlights) and deep charcoal/navy surfaces in Dark Mode, plus full **Simple (Beginner)** vs. **Advanced** interface toggle.
- **2-Step Role-Based Login Portal (Simulated):**
  - **Household Customers:** Codes `SUB-101` through `SUB-105` · Password `1234`
  - **Generator Operator:** ID `OP-ADMIN` · Password `admin123`
  - Includes a one-click **Demo Auto-Fill** helper button for fast exam inspection.
- **Dual Currency Display (IQD & USD):** Every tariff, balance, invoice, and receipt displays both IQD and USD (`100,000 IQD / $66.67`) using a customizable USD-to-IQD exchange rate in **Operator Settings** (default `1 USD = 1,500 IQD`).
- **3 Flexible Pricing Models:** Operators can choose **Fixed Monthly Ampere Rate**, **Ampere-per-Hour (Run-Time Based)**, or **Ampere-per-Cycle**, with step-by-step calculation formulas shown on every bill and printable invoice.
- **Simulated Kurdistan Online Payments:** Household customers can pay unpaid or overdue bills via **FastPay Wallet**, **FIB (First Iraqi Bank)**, or **Credit/Debit Card**, generating a printable digital receipt with a Transaction ID and immediately updating Operator revenue.
- **Pure SVG Data Visualizations:** Weekly operating hours pill bar chart, live interactive Play/Pause/Reset operating cycle ring gauge, and monthly collection/capacity donut chart — zero external chart libraries required.
- **Multilingual & RTL Ready:** Instant switching across **English**, **Kurdish Sorani (`کوردی سۆرانی`)**, and **Arabic (`العربية`)** with automatic LTR/RTL layout mirroring.

## How to Run

### Option 1 — Open Directly in Browser (No Build Step)
1. Download and extract the project folder (or `mwalida-hub.zip`).
2. Double-click `index.html` to open it directly in Chrome, Edge, Firefox, or Safari.
3. No Node.js server, bundler, database, or API key is required.

### Option 2 — Local Development Server (Optional)
```bash
npm run dev
```

## Project Structure

- `index.html` — Application shell and static script/stylesheet links
- `style.css` — Responsive Bento-grid light/dark theme tokens, RTL logical layout rules, and `@media print` invoice/receipt styles
- `core.js` — Pure JavaScript dual-currency math, 3 pricing models, credential/payment validation, schedule analytics, CSV generation, and initial demo dataset
- `i18n.js` — Centralized translation dictionary for **English**, **Kurdish Sorani**, and **Arabic**
- `script.js` — DOM rendering, SVG charts, live cycle timer, 2-step login, online payment gateway, modals, printable invoices, and `localStorage` persistence
- `tests/core.test.ts` — Automated `node:test` unit tests
- `submission.txt` — Exam submission summary and hosted URL placeholder

## Simulated Features & Limitations

- **Demonstration Access & Gateways Only:** Login credentials and Kurdistan payment gateways (FastPay, FIB, Card) are simulated in the browser with no real authentication or real banking API calls.
- **Simulated Hardware Telemetry:** Generator status (`Running`, `Stopped`, `Maintenance`, `Overload`) and feeder load readings are simulated demonstration values.
- **Local Persistence (`localStorage`):** All edits persist across page refreshes in the same browser via `localStorage`. Open **Operator Console → Settings → Restore Demo Data** at any time to reset.
