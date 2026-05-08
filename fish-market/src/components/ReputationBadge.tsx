import type { TrustLevel } from "../data/types";

interface Props {
  score: number;
  trustLevel: TrustLevel;
  size?: "sm" | "md" | "lg";
  showScore?: boolean;
}

const TRUST_CONFIG: Record<TrustLevel, { label: string; icon: string; bg: string; text: string; border: string }> = {
  SUPER_TRUST: {
    label: "超级诚信",
    icon: "★",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-300",
  },
  TRUSTED: {
    label: "优质买家",
    icon: "✓",
    bg: "bg-sky-50",
    text: "text-sky-700",
    border: "border-sky-300",
  },
  NEUTRAL: {
    label: "普通买家",
    icon: "•",
    bg: "bg-gray-50",
    text: "text-gray-600",
    border: "border-gray-300",
  },
  BE_CAREFUL: {
    label: "谨慎交易",
    icon: "!",
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-300",
  },
  BLACKLISTED: {
    label: "黑榜买家",
    icon: "✕",
    bg: "bg-red-50",
    text: "text-red-700",
    border: "border-red-300",
  },
};

const SIZE_CLASSES = {
  sm: "text-xs px-1.5 py-0.5 gap-0.5",
  md: "text-sm px-2 py-1 gap-1",
  lg: "text-base px-3 py-1.5 gap-1.5",
};

export default function ReputationBadge({ score, trustLevel, size = "md", showScore = false }: Props) {
  const cfg = TRUST_CONFIG[trustLevel];
  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold ${cfg.bg} ${cfg.text} ${cfg.border} ${SIZE_CLASSES[size]}`}
    >
      <span className={size === "sm" ? "text-xs" : "text-sm"}>{cfg.icon}</span>
      <span>{cfg.label}</span>
      {showScore && <span className="opacity-70">· {score}</span>}
    </span>
  );
}
