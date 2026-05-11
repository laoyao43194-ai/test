import { useState } from "react";
import { BID_OFFERS, getBuyerById } from "../data/mockData";
import type { BidOffer, User, TrustLevel } from "../data/types";
import ReputationBadge from "../components/ReputationBadge";
import ScoreRing from "../components/ScoreRing";

const TRUST_WARNING: Record<TrustLevel, { icon: string; color: string; bg: string; borderColor: string; text: string }> = {
  SUPER_TRUST: {
    icon: "✅",
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    borderColor: "border-emerald-200",
    text: "金牌信誉买家，近30天履约率极高，强烈推荐优先合作。",
  },
  TRUSTED: {
    icon: "👍",
    color: "text-sky-700",
    bg: "bg-sky-50",
    borderColor: "border-sky-200",
    text: "优质买家，信用记录良好，合作较为顺畅。",
  },
  NEUTRAL: {
    icon: "ℹ️",
    color: "text-gray-600",
    bg: "bg-gray-50",
    borderColor: "border-gray-200",
    text: "普通买家，无突出记录，正常合作即可。",
  },
  BE_CAREFUL: {
    icon: "⚠️",
    color: "text-amber-700",
    bg: "bg-amber-50",
    borderColor: "border-amber-300",
    text: "注意：该买家曾有压价或逾期记录，建议收取足额保证金后再合作。",
  },
  BLACKLISTED: {
    icon: "🚫",
    color: "text-red-700",
    bg: "bg-red-50",
    borderColor: "border-red-300",
    text: "高风险买家！已被列入黑榜，有多次保证金扣除记录，请极其谨慎。",
  },
};

function TrustWarningBanner({ buyer }: { buyer: User }) {
  const cfg = TRUST_WARNING[buyer.reputation.trustLevel];
  return (
    <div className={`rounded-xl border p-3 ${cfg.bg} ${cfg.borderColor}`}>
      <div className="flex items-start gap-2">
        <span className="text-lg mt-0.5">{cfg.icon}</span>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold ${cfg.color}`}>{cfg.text}</p>
          <div className="flex flex-wrap gap-3 mt-2 text-xs text-gray-500">
            <span>履约率 <strong className={cfg.color}>{buyer.reputation.fulfillmentRate}%</strong></span>
            <span>已完成 <strong className={cfg.color}>{buyer.reputation.completedDeals} 单</strong></span>
            {buyer.reputation.blackListCount > 0 && (
              <span className="text-red-600">投诉记录 <strong>{buyer.reputation.blackListCount} 次</strong></span>
            )}
            {buyer.reputation.depositDeducted > 0 && (
              <span className="text-amber-600">扣保证金 <strong>{buyer.reputation.depositDeducted} 次</strong></span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function OfferDetailModal({ offer, buyer, onClose }: { offer: BidOffer; buyer: User; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-t-3xl w-full max-w-md p-5 pb-10 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle bar */}
        <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto mb-4" />

        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-gray-800">{offer.fish.name}</h2>
            <p className="text-gray-400 text-sm mt-0.5">{offer.location}</p>
          </div>
          <div className="text-right">
            <p className="text-coral-500 text-2xl font-bold">¥{offer.pricePerUnit}</p>
            <p className="text-gray-400 text-xs">元/{offer.fish.unit}</p>
          </div>
        </div>

        {/* Buyer info with badge */}
        <div className="bg-gray-50 rounded-2xl p-4 mb-4">
          <p className="text-xs text-gray-400 mb-2 uppercase tracking-wide">买家信息</p>
          <div className="flex items-center gap-3">
            <div className="text-3xl">{buyer.avatar}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-gray-800">{buyer.name}</span>
                <ReputationBadge
                  score={buyer.reputation.score}
                  trustLevel={buyer.reputation.trustLevel}
                  size="sm"
                />
              </div>
              <p className="text-xs text-gray-400 mt-0.5">{buyer.location}</p>
            </div>
            <ScoreRing score={buyer.reputation.score} size={52} strokeWidth={5} />
          </div>
        </div>

        {/* Trust Warning Banner */}
        <TrustWarningBanner buyer={buyer} />

        {/* Offer details grid */}
        <div className="grid grid-cols-2 gap-3 mt-4">
          {[
            { label: "需求数量", value: `${offer.quantity} ${offer.fish.unit}` },
            { label: "总金额", value: `¥${offer.totalAmount.toLocaleString()}` },
            { label: "截止日期", value: offer.deadline },
            {
              label: "保证金",
              value: offer.depositGuaranteed ? `¥${offer.depositAmount.toLocaleString()}` : "未缴纳",
              highlight: !offer.depositGuaranteed,
            },
          ].map((item) => (
            <div key={item.label} className="bg-gray-50 rounded-xl p-3">
              <p className="text-xs text-gray-400">{item.label}</p>
              <p className={`font-bold mt-0.5 ${item.highlight ? "text-amber-600" : "text-gray-800"}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>

        {offer.notes && (
          <div className="mt-3 bg-gray-50 rounded-xl p-3">
            <p className="text-xs text-gray-400">备注</p>
            <p className="text-sm text-gray-700 mt-0.5">{offer.notes}</p>
          </div>
        )}

        {/* Recent reputation records */}
        {buyer.reputation.recentRecords.length > 0 && (
          <div className="mt-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide mb-2">近期交易记录</p>
            <div className="space-y-2">
              {buyer.reputation.recentRecords.map((rec) => (
                <div key={rec.id} className="flex items-start gap-2 text-sm">
                  <span className="text-base mt-0.5">
                    {rec.type === "praise" ? "⭐" : rec.type === "complaint" ? "📋" : rec.type === "deposit_deducted" ? "💸" : rec.type === "price_manipulation" ? "⚠️" : "🕐"}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-gray-700">{rec.description}</p>
                    <p className="text-xs text-gray-400">{rec.date}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-600 font-semibold"
          >
            关闭
          </button>
          <button
            disabled={buyer.reputation.trustLevel === "BLACKLISTED"}
            className={`flex-2 flex-grow-[2] py-3 rounded-2xl font-bold text-white transition-colors ${
              buyer.reputation.trustLevel === "BLACKLISTED"
                ? "bg-gray-300 cursor-not-allowed"
                : "bg-ocean-600 hover:bg-ocean-700 active:scale-95"
            }`}
          >
            {buyer.reputation.trustLevel === "BLACKLISTED" ? "不可接单（黑榜）" : "立即接单"}
          </button>
        </div>
      </div>
    </div>
  );
}

function OfferCard({
  offer,
  buyer,
  onTap,
}: {
  offer: BidOffer;
  buyer: User;
  onTap: () => void;
}) {
  const rep = buyer.reputation;
  const isRisky = rep.trustLevel === "BE_CAREFUL" || rep.trustLevel === "BLACKLISTED";
  const isTop = rep.trustLevel === "SUPER_TRUST";

  return (
    <button
      onClick={onTap}
      className={`w-full bg-white rounded-2xl shadow-sm border text-left p-4 hover:shadow-md transition-all active:scale-[0.99] ${
        isRisky ? "border-amber-200" : isTop ? "border-emerald-200" : "border-gray-100"
      }`}
    >
      {/* Top row: fish + price */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-gray-800">{offer.fish.name}</span>
            {isTop && (
              <span className="bg-emerald-100 text-emerald-700 text-xs font-semibold px-1.5 py-0.5 rounded-full">
                推荐
              </span>
            )}
            {isRisky && (
              <span className="bg-amber-100 text-amber-700 text-xs font-semibold px-1.5 py-0.5 rounded-full">
                ⚠ 注意
              </span>
            )}
          </div>
          <p className="text-xs text-gray-400 mt-0.5">{offer.location}</p>
        </div>
        <div className="text-right">
          <p className="text-coral-500 text-xl font-bold">¥{offer.pricePerUnit}</p>
          <p className="text-gray-400 text-xs">元/{offer.fish.unit}</p>
        </div>
      </div>

      {/* Buyer row with inline badge */}
      <div className="flex items-center gap-2 mb-3">
        <span className="text-xl">{buyer.avatar}</span>
        <span className="font-medium text-gray-700 text-sm">{buyer.name}</span>
        {/* Inline reputation badge — key UX: appears right next to buyer name */}
        <ReputationBadge
          score={rep.score}
          trustLevel={rep.trustLevel}
          size="sm"
        />
        <span className="ml-auto text-xs text-gray-400">履约 {rep.fulfillmentRate}%</span>
      </div>

      {/* Bottom row: quantity + deposit */}
      <div className="flex items-center gap-3 text-xs text-gray-500">
        <span className="bg-gray-100 rounded-lg px-2 py-1">📦 {offer.quantity}{offer.fish.unit}</span>
        {offer.depositGuaranteed ? (
          <span className="bg-emerald-50 text-emerald-700 rounded-lg px-2 py-1">🔒 保证金 ¥{offer.depositAmount}</span>
        ) : (
          <span className="bg-amber-50 text-amber-700 rounded-lg px-2 py-1">⚠ 无保证金</span>
        )}
        <span className="ml-auto">截止 {offer.deadline}</span>
      </div>
    </button>
  );
}

type FilterType = "all" | "trusted" | "risky";

export default function Bidding() {
  const [selectedOffer, setSelectedOffer] = useState<BidOffer | null>(null);
  const [filter, setFilter] = useState<FilterType>("all");

  const selectedBuyer = selectedOffer ? getBuyerById(selectedOffer.buyerId) : null;

  const filteredOffers = BID_OFFERS.filter((o) => {
    const buyer = getBuyerById(o.buyerId);
    if (!buyer) return false;
    if (filter === "trusted")
      return buyer.reputation.trustLevel === "SUPER_TRUST" || buyer.reputation.trustLevel === "TRUSTED";
    if (filter === "risky")
      return buyer.reputation.trustLevel === "BE_CAREFUL" || buyer.reputation.trustLevel === "BLACKLISTED";
    return true;
  });

  const FILTERS: { key: FilterType; label: string }[] = [
    { key: "all", label: "全部" },
    { key: "trusted", label: "优质买家" },
    { key: "risky", label: "风险预警" },
  ];

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-md mx-auto px-4 pt-10 pb-3">
          <h1 className="text-xl font-bold text-gray-800 mb-3">求购大厅</h1>
          {/* Filter tabs */}
          <div className="flex gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  filter === f.key
                    ? "bg-ocean-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tips banner */}
      <div className="max-w-md mx-auto px-4 mt-3">
        <div className="bg-ocean-50 border border-ocean-100 rounded-xl px-3 py-2 flex items-center gap-2 text-xs text-ocean-700">
          <span>💡</span>
          <span>点击报价卡片可查看买家信用详情，诚信评分越高越值得优先合作。</span>
        </div>
      </div>

      {/* Offers list */}
      <div className="max-w-md mx-auto px-4 mt-3 space-y-3">
        {filteredOffers.map((offer) => {
          const buyer = getBuyerById(offer.buyerId);
          if (!buyer) return null;
          return (
            <OfferCard
              key={offer.id}
              offer={offer}
              buyer={buyer}
              onTap={() => setSelectedOffer(offer)}
            />
          );
        })}
        {filteredOffers.length === 0 && (
          <div className="text-center py-12 text-gray-400">
            <p className="text-4xl mb-2">🐟</p>
            <p>暂无符合条件的报价</p>
          </div>
        )}
      </div>

      {/* Detail modal */}
      {selectedOffer && selectedBuyer && (
        <OfferDetailModal
          offer={selectedOffer}
          buyer={selectedBuyer}
          onClose={() => setSelectedOffer(null)}
        />
      )}
    </div>
  );
}
