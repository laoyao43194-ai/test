import Link from "next/link";
import {
  Anchor,
  Receipt,
  Shield,
  BookOpen,
  Scale,
  ChevronRight,
  Fish,
  DollarSign,
  FileText,
} from "lucide-react";

const features = [
  {
    icon: <Scale className="h-6 w-6 text-blue-400" />,
    title: "Smart Invoice Engine",
    description:
      "Instantly calculates total payout from final verified weight × winning bid price. Auto-deducts platform fees and fuel advances.",
  },
  {
    icon: <DollarSign className="h-6 w-6 text-green-400" />,
    title: "Payment Gateway",
    description:
      "Three payment paths: Interac e-Transfer, Stripe Connect direct deposit, or Escrow Service — with QR-code triggered release.",
  },
  {
    icon: <BookOpen className="h-6 w-6 text-cyan-400" />,
    title: "Credit Ledger",
    description:
      "Record transactions as credits (账期) for long-term partners. Tracks outstanding balances for weekly payout cycles.",
  },
  {
    icon: <Shield className="h-6 w-6 text-purple-400" />,
    title: "Escrow Service",
    description:
      "Buyer deposits funds at auction win. Funds held securely and released only after Digital Handover QR is scanned.",
  },
  {
    icon: <FileText className="h-6 w-6 text-amber-400" />,
    title: "PDF Smart Receipt",
    description:
      "Generate bilingual PDF receipts with Catch ID, buyer/seller info, price breakdown, tax lines, and timestamp.",
  },
  {
    icon: <Fish className="h-6 w-6 text-teal-400" />,
    title: "HST & Export Compliance",
    description:
      "Nova Scotia HST toggle: raw export = zero-rated; domestic/processed = 15% HST. Export Ready tag triggers CFIA documentation checklist.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
      {/* Hero */}
      <div className="max-w-2xl mx-auto px-4 pt-16 pb-12 text-center">
        <div className="flex justify-center mb-6">
          <div className="rounded-2xl bg-blue-600 p-4 shadow-xl shadow-blue-500/30">
            <Anchor className="h-10 w-10 text-white" />
          </div>
        </div>
        <h1 className="text-4xl font-black text-white tracking-tight">
          HalifaxFish
          <span className="text-blue-400"> Settlement</span>
        </h1>
        <p className="mt-3 text-lg text-blue-200 font-medium">
          Instant · Transparent · Digital
        </p>
        <p className="mt-4 text-sm text-gray-400 max-w-lg mx-auto leading-relaxed">
          Replacing delayed weekly/monthly cash settlements in the Halifax fishing industry
          with real-time, QR-verified, digitally invoiced payouts.
        </p>
        <div className="mt-8 flex gap-3 justify-center flex-wrap">
          <Link
            href="/settlement"
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-500 active:scale-95 transition-all shadow-lg shadow-blue-500/30"
          >
            <Receipt className="h-4 w-4" />
            Start Settlement Demo
            <ChevronRight className="h-4 w-4" />
          </Link>
          <a
            href="https://github.com"
            className="flex items-center gap-2 rounded-xl border border-white/20 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-all"
          >
            View on GitHub
          </a>
        </div>
      </div>

      {/* Features Grid */}
      <div className="max-w-2xl mx-auto px-4 pb-16 grid grid-cols-1 sm:grid-cols-2 gap-4">
        {features.map((f) => (
          <div
            key={f.title}
            className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur p-5 space-y-2"
          >
            <div className="rounded-xl bg-white/10 w-fit p-2">{f.icon}</div>
            <p className="text-sm font-bold text-white">{f.title}</p>
            <p className="text-xs text-gray-400 leading-relaxed">{f.description}</p>
          </div>
        ))}
      </div>

      {/* Footer */}
      <footer className="border-t border-white/10 py-6">
        <p className="text-center text-xs text-gray-500">
          HalifaxFish Platform · Halifax, Nova Scotia · All amounts in CAD ·{" "}
          <span className="text-blue-400">PWA-Ready</span>
        </p>
      </footer>
    </div>
  );
}
