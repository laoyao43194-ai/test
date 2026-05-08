import { useState } from "react";
import { RED_LIST_FULL, BLACK_LIST_FULL } from "../data/mockData";
import type { LeaderboardEntry } from "../data/types";
import ScoreRing from "../components/ScoreRing";
import ReputationBadge from "../components/ReputationBadge";

const RANK_ICONS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
const ROLE_LABEL: Record<string, string> = { buyer: "买家", fisherman: "渔民" };

function maskName(name: string): string {
  if (name.length <= 1) return name;
  return name[0] + "**";
}

function BlackListCard({ entry, onReveal }: { entry: LeaderboardEntry; onReveal: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const { user } = entry;

  const handleReveal = () => {
    setRevealed(true);
    onReveal();
  };

  return (
    <div className="bg-white border border-red-100 rounded-2xl p-4">
      <div className="flex items-center gap-3">
        {/* Rank */}
        <div className="w-8 text-center">
          <span className="text-base font-bold text-red-400">#{entry.rank}</span>
        </div>

        {/* Avatar (always show) */}
        <div className="text-2xl">{user.avatar}</div>

        {/* Identity info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-bold text-gray-800">{revealed ? user.name : maskName(user.name)}</span>
            <ReputationBadge score={user.reputation.score} trustLevel={user.reputation.trustLevel} size="sm" />
          </div>
          <p className="text-xs text-gray-400 mt-0.5">
            {revealed ? user.location : `${ROLE_LABEL[user.role]} · 已隐藏位置`}
          </p>
        </div>

        {/* Score ring */}
        <ScoreRing score={user.reputation.score} size={44} strokeWidth={4} />
      </div>

      {/* Warning stats */}
      <div className="mt-3 flex flex-wrap gap-2">
        {user.reputation.depositDeducted > 0 && (
          <span className="bg-red-50 text-red-600 text-xs px-2 py-1 rounded-lg font-medium">
            💸 扣保证金 {user.reputation.depositDeducted} 次
          </span>
        )}
        {user.reputation.priceManipulationCount > 0 && (
          <span className="bg-amber-50 text-amber-700 text-xs px-2 py-1 rounded-lg font-medium">
            ⚠ 压价 {user.reputation.priceManipulationCount} 次
          </span>
        )}
        <span className="bg-gray-50 text-gray-500 text-xs px-2 py-1 rounded-lg">
          履约率 {user.reputation.fulfillmentRate}%
        </span>
      </div>

      {/* Reveal button / records */}
      {!revealed ? (
        <button
          onClick={handleReveal}
          className="mt-3 w-full text-center text-xs text-red-500 font-semibold border border-red-200 rounded-xl py-2 hover:bg-red-50 transition-colors"
        >
          点击查看黑历史详情 ›
        </button>
      ) : (
        <div className="mt-3 space-y-1.5">
          {user.reputation.recentRecords.map((rec) => (
            <div key={rec.id} className="flex items-start gap-2 text-xs text-gray-600 bg-red-50 rounded-xl px-3 py-2">
              <span>{rec.type === "deposit_deducted" ? "💸" : rec.type === "price_manipulation" ? "⚠️" : rec.type === "complaint" ? "📋" : "🔴"}</span>
              <div>
                <p>{rec.description}</p>
                <p className="text-gray-400">{rec.date}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RedListCard({ entry }: { entry: LeaderboardEntry }) {
  const { user } = entry;

  return (
    <div
      className={`bg-white rounded-2xl p-4 border ${
        entry.rank === 1
          ? "border-gold-400 shadow-sm shadow-gold-100"
          : entry.rank === 2
          ? "border-gray-200"
          : "border-gray-100"
      }`}
    >
      <div className="flex items-center gap-3">
        {/* Rank icon */}
        <div className="w-8 text-center">
          {entry.rank <= 3 ? (
            <span className="text-xl">{RANK_ICONS[entry.rank]}</span>
          ) : (
            <span className="text-sm font-bold text-gray-400">#{entry.rank}</span>
          )}
        </div>

        {/* Avatar */}
        <div className="text-2xl">{user.avatar}</div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-gray-800">{user.name}</span>
            {entry.badge && (
              <span className="bg-gold-100 text-gold-600 text-xs font-bold px-2 py-0.5 rounded-full">
                🏅 {entry.badge}
              </span>
            )}
            <span className="text-xs text-gray-400">{ROLE_LABEL[user.role]}</span>
          </div>
          <p className="text-xs text-gray-400 mt-0.5">{user.location}</p>
        </div>

        {/* Score ring */}
        <ScoreRing score={user.reputation.score} size={48} strokeWidth={5} />
      </div>

      {/* Stats */}
      <div className="mt-3 flex flex-wrap gap-2">
        <span className="bg-emerald-50 text-emerald-700 text-xs px-2 py-1 rounded-lg font-medium">
          ✓ 履约率 {user.reputation.fulfillmentRate}%
        </span>
        <span className="bg-sky-50 text-sky-700 text-xs px-2 py-1 rounded-lg font-medium">
          📦 {user.reputation.completedDeals} 单
        </span>
        <span className="bg-gray-50 text-gray-500 text-xs px-2 py-1 rounded-lg">
          加入 {user.reputation.joinedDate.split("-")[0]}年
        </span>
      </div>
    </div>
  );
}

type Tab = "red" | "black";

export default function Leaderboard() {
  const [tab, setTab] = useState<Tab>("red");
  const [search, setSearch] = useState("");

  const handleReveal = () => {
    // In production: log who viewed which record for auditing
  };

  const filterBySearch = (entries: LeaderboardEntry[]) => {
    if (!search.trim()) return entries;
    const q = search.toLowerCase();
    return entries.filter(
      (e) =>
        e.user.name.toLowerCase().includes(q) ||
        e.user.location.toLowerCase().includes(q)
    );
  };

  const redEntries = filterBySearch(RED_LIST_FULL);
  const blackEntries = filterBySearch(BLACK_LIST_FULL);

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header */}
      <div className="bg-gradient-to-br from-ocean-800 to-ocean-600 pt-12 pb-6 px-4">
        <div className="max-w-md mx-auto">
          <h1 className="text-white text-2xl font-bold">码头信誉中心</h1>
          <p className="text-ocean-200 text-sm mt-1">诚信记录，一查便知</p>
        </div>
      </div>

      <div className="max-w-md mx-auto px-4 -mt-1">
        {/* Search bar */}
        <div className="relative mt-4 mb-4">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
          <input
            type="text"
            placeholder="搜索买家或渔民姓名 / 地区…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-2xl py-3 pl-9 pr-4 text-sm focus:outline-none focus:border-ocean-400 shadow-sm"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-lg"
            >
              ×
            </button>
          )}
        </div>

        {/* Tab switcher */}
        <div className="flex bg-gray-100 rounded-2xl p-1 mb-4">
          <button
            onClick={() => setTab("red")}
            className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all ${
              tab === "red"
                ? "bg-white text-emerald-700 shadow-sm"
                : "text-gray-500"
            }`}
          >
            🏆 红榜（诚信榜）
          </button>
          <button
            onClick={() => setTab("black")}
            className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all ${
              tab === "black"
                ? "bg-white text-red-600 shadow-sm"
                : "text-gray-500"
            }`}
          >
            🚨 黑榜（观察名单）
          </button>
        </div>

        {/* Explanation banner */}
        {tab === "red" && (
          <div className="bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2.5 mb-4 text-xs text-emerald-700 flex items-start gap-2">
            <span className="text-sm mt-0.5">💚</span>
            <span>红榜成员均经过平台认证，履约率高，优先推荐合作。排名按诚信综合评分计算。</span>
          </div>
        )}
        {tab === "black" && (
          <div className="bg-red-50 border border-red-100 rounded-xl px-3 py-2.5 mb-4 text-xs text-red-700 flex items-start gap-2">
            <span className="text-sm mt-0.5">⚠️</span>
            <span>黑榜成员姓名默认隐藏，点击卡片可查看详情。如发现黑榜买家主动联系，请谨慎核实。</span>
          </div>
        )}

        {/* List */}
        <div className="space-y-3 pb-4">
          {tab === "red" &&
            (redEntries.length > 0 ? (
              redEntries.map((entry) => <RedListCard key={entry.user.id} entry={entry} />)
            ) : (
              <div className="text-center py-12 text-gray-400">
                <p className="text-4xl mb-2">🔍</p>
                <p>未找到匹配的诚信买家</p>
              </div>
            ))}

          {tab === "black" &&
            (blackEntries.length > 0 ? (
              blackEntries.map((entry) => (
                <BlackListCard key={entry.user.id} entry={entry} onReveal={handleReveal} />
              ))
            ) : (
              <div className="text-center py-12 text-gray-400">
                <p className="text-4xl mb-2">🔍</p>
                <p>未找到匹配记录</p>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
