# HalifaxFish Settlement Platform

A Progressive Web App (PWA) for instant, transparent, and digital fish catch settlement in the Halifax, Nova Scotia fishing industry.

## What This Solves

Traditional fisheries payment in the Halifax area suffers from delayed weekly/monthly settlements — creating cash-flow pressure on fishermen and opacity in pricing. This platform digitizes the entire settlement workflow: from QR-code digital handover → verified weight → auto-calculated invoice → instant payment.

---

## Settlement System Architecture

### Group 1 – Smart Invoice Engine (`lib/settlement-engine.ts`)

Once the Digital Handover QR code is scanned and the buyer enters the **Final Verified Weight**, the engine instantly computes:

```
Total Payout = Final Verified Weight (kg) × Winning Bid Price (CAD/kg)
```

- Auto-deducts a 1% platform service fee (configurable)
- Auto-deducts any pre-agreed fuel advances
- Generates a full price breakdown with line items
- Produces a PDF receipt (`lib/pdf-generator.ts`) for both parties containing:
  - Catch ID, Buyer/Seller info, Price breakdown, HST lines, Timestamp
  - Export documentation checklist (if international buyer)

### Group 2 – Payment Gateway (`components/PaymentGateway.tsx`)

Three settlement paths:

| Option | Description |
|--------|-------------|
| **A: Interac e-Transfer** | Canada's standard instant bank transfer. Buyer sends to fisherman's registered email. |
| **A: Stripe Connect** | Automated ACH/EFT direct deposit via Stripe Connect API (placeholder for integration). |
| **B: Escrow Service (担保交易)** | Buyer deposits bid amount into platform escrow at auction win. Funds released only after QR handover confirmed. |
| **C: Credit Ledger (账期记录)** | Long-term partners can record as credit, tracked in a ledger until weekly batch payout. |

### Group 3 – HST & Currency (`components/TaxCurrencyPanel.tsx`)

Halifax market compliance:

- All transactions denominated in **CAD (Canadian Dollars)**
- **HST toggle**: 15% Nova Scotia HST
  - Raw seafood for export → **zero-rated** (ETA Schedule VI)
  - Processed goods / domestic buyers → **15% HST**
- **Export Ready tag**: triggered when buyer is an international exporter → generates CFIA documentation checklist

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, TypeScript, Tailwind CSS)
- **PDF Generation**: jsPDF + jspdf-autotable (client-side, no server needed)
- **PWA**: Custom service worker (`public/sw.js`) + Web App Manifest
- **Icons**: Lucide React

---

## Project Structure

```
halifaxfish-settlement/
├── app/
│   ├── layout.tsx              # PWA metadata, viewport, SW registration
│   ├── page.tsx                # Landing page
│   └── settlement/page.tsx     # Settlement demo page
├── components/
│   ├── SettlementFlow.tsx      # Main multi-step settlement wizard
│   ├── WeightInput.tsx         # Final weight entry + QR scan status
│   ├── InvoiceSummary.tsx      # Auto-calculated invoice display
│   ├── PaymentGateway.tsx      # Payment method selector (A/B/C)
│   ├── TaxCurrencyPanel.tsx    # HST/CAD/Export compliance panel
│   ├── CreditLedger.tsx        # Credit account ledger view
│   └── ui/Badge.tsx            # Reusable badge component
├── lib/
│   ├── types.ts                # All TypeScript domain types
│   ├── settlement-engine.ts    # Core calculation logic
│   ├── pdf-generator.ts        # jsPDF receipt generator
│   ├── mock-data.ts            # Demo data (domestic + export scenarios)
│   └── utils.ts                # cn() helper
└── public/
    ├── manifest.json           # PWA manifest
    ├── sw.js                   # Service worker
    └── icons/                  # PWA icons
```

---

## Getting Started

```bash
cd halifaxfish-settlement
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the landing page, or go directly to [http://localhost:3000/settlement](http://localhost:3000/settlement) for the settlement demo.

**Demo scenarios** (toggle on the settlement page):
1. **Domestic Buyer** – Maritime Fresh Co., HST applicable at 15%
2. **International Exporter** – Pacific Rim Seafood Imports, zero-rated export

---

## Key Business Rules

| Rule | Value |
|------|-------|
| Platform service fee | 1% of gross payout |
| Nova Scotia HST rate | 15% |
| Zero-rating condition | Raw seafood + international exporter buyer |
| Default currency | CAD |
| Credit cycle | Weekly (Friday payout) |
| Escrow release trigger | QR code digital handover confirmation |
