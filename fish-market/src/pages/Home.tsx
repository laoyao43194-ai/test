import { useNavigate } from "react-router-dom";
import { BUYERS, FISHERMEN } from "../data/mockData";
import ScoreRing from "../components/ScoreRing";

const topBuyer = BUYERS.reduce((a, b) => (a.reputation.score > b.reputation.score ? a : b));
const topFisherman = FISHERMEN.reduce((a, b) => (a.reputation.score > b.reputation.score ? a : b));

const QUICK_ACTIONS = [
  { label: "发布求购", icon: "📢", path: "/bidding" },
  { label: "查看报价", icon: "🐟", path: "/bidding" },
  { label: "信誉中心", icon: "🏆", path: "/leaderboard" },
  { label: "我的账户", icon: "👤", path: "/profile" },
];

const MARKET_PRICES = [
  { name: "带鱼", price: "14.5", trend: "↑", trendColor: "text-red-500" },
  { name: "鲈鱼", price: "28.0", trend: "→", trendColor: "text-gray-400" },
  { name: "对虾", price: "35.0", trend: "↑", trendColor: "text-red-500" },
  { name: "石斑鱼", price: "65.0", trend: "↓", trendColor: "text-emerald-500" },
  { name: "马鲛鱼", price: "22.0", trend: "↑", trendColor: "text-red-500" },
];

export default function Home() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header */}
      <div className="bg-gradient-to-br from-ocean-700 to-ocean-500 pt-12 pb-8 px-4 rounded-b-3xl shadow-lg">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-between mb-1">
            <div>
              <p className="text-ocean-200 text-sm">早上好，林老渔</p>
              <h1 className="text-white text-2xl font-bold tracking-tight">码头集市</h1>
            </div>
            <div className="bg-white/20 rounded-full p-2 text-2xl">🎣</div>
          </div>
          <p className="text-ocean-100 text-xs mt-1">5月8日 · 阳江海陵岛 · 东南风3级</p>
        </div>
      </div>

      <div className="max-w-md mx-auto px-4 mt-5 space-y-4">
        {/* Spotlight Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">🌟</span>
              <span className="font-bold text-gray-800 text-base">今日诚信之星</span>
            </div>
            <button
              onClick={() => navigate("/leaderboard")}
              className="text-ocean-500 text-xs font-medium flex items-center gap-0.5 hover:text-ocean-700 transition-colors"
            >
              查看完整红黑榜 <span className="text-base leading-none">›</span>
            </button>
          </div>

          <div className="px-4 pb-4 grid grid-cols-2 gap-3">
            {/* Top Buyer */}
            <div
              className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl p-3 cursor-pointer hover:shadow-sm transition-shadow"
              onClick={() => navigate("/leaderboard")}
            >
              <div className="flex items-center gap-2 mb-2">
                <div className="text-2xl">{topBuyer.avatar}</div>
                <div className="min-w-0">
                  <p className="text-xs text-gray-500 leading-none">最高诚信买家</p>
                  <p className="font-bold text-gray-800 text-sm truncate">{topBuyer.name}</p>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <ScoreRing score={topBuyer.reputation.score} size={48} strokeWidth={5} />
                <div className="text-right">
                  <p className="text-xs text-gray-400">履约率</p>
                  <p className="text-emerald-600 font-bold text-lg leading-none">
                    {topBuyer.reputation.fulfillmentRate}%
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">{topBuyer.reputation.completedDeals} 单</p>
                </div>
              </div>
              <div className="mt-2 inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 text-xs font-semibold px-2 py-0.5 rounded-full">
                <span>★</span>
                <span>金牌买家</span>
              </div>
            </div>

            {/* Top Fisherman */}
            <div
              className="bg-gradient-to-br from-sky-50 to-blue-50 rounded-xl p-3 cursor-pointer hover:shadow-sm transition-shadow"
              onClick={() => navigate("/leaderboard")}
            >
              <div className="flex items-center gap-2 mb-2">
                <div className="text-2xl">{topFisherman.avatar}</div>
                <div className="min-w-0">
                  <p className="text-xs text-gray-500 leading-none">最高诚信渔民</p>
                  <p className="font-bold text-gray-800 text-sm truncate">{topFisherman.name}</p>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <ScoreRing score={topFisherman.reputation.score} size={48} strokeWidth={5} />
                <div className="text-right">
                  <p className="text-xs text-gray-400">履约率</p>
                  <p className="text-sky-600 font-bold text-lg leading-none">
                    {topFisherman.reputation.fulfillmentRate}%
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">{topFisherman.reputation.completedDeals} 单</p>
                </div>
              </div>
              <div className="mt-2 inline-flex items-center gap-1 bg-sky-100 text-sky-700 text-xs font-semibold px-2 py-0.5 rounded-full">
                <span>⚓</span>
                <span>年度之星</span>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-4 gap-2">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.label}
              onClick={() => navigate(action.path)}
              className="bg-white rounded-2xl p-3 flex flex-col items-center gap-1.5 shadow-sm border border-gray-100 hover:bg-ocean-50 transition-colors active:scale-95"
            >
              <span className="text-2xl">{action.icon}</span>
              <span className="text-xs text-gray-600 font-medium">{action.label}</span>
            </button>
          ))}
        </div>

        {/* Market Prices */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span>📊</span>
              <span className="font-bold text-gray-800">今日行情</span>
            </div>
            <span className="text-xs text-gray-400">元/斤</span>
          </div>
          <div className="space-y-2">
            {MARKET_PRICES.map((item) => (
              <div key={item.name} className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
                <span className="text-sm text-gray-700">{item.name}</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-gray-800">¥{item.price}</span>
                  <span className={`text-sm font-bold ${item.trendColor}`}>{item.trend}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Active Bids Preview */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span>🔥</span>
              <span className="font-bold text-gray-800">热门求购</span>
            </div>
            <button
              onClick={() => navigate("/bidding")}
              className="text-ocean-500 text-xs font-medium hover:text-ocean-700"
            >
              全部 ›
            </button>
          </div>
          <div className="space-y-2">
            {[
              { fish: "石斑鱼", price: 65, qty: 100, buyer: "孙海味", trust: "优质买家", badge: "bg-sky-100 text-sky-700" },
              { fish: "鲈鱼", price: 28, qty: 200, buyer: "张水产", trust: "超级诚信", badge: "bg-emerald-100 text-emerald-700" },
            ].map((item) => (
              <button
                key={item.fish}
                onClick={() => navigate("/bidding")}
                className="w-full flex items-center justify-between py-2 px-3 bg-gray-50 rounded-xl hover:bg-ocean-50 transition-colors text-left"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-800 text-sm">{item.fish}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${item.badge}`}>{item.trust}</span>
                  </div>
                  <span className="text-xs text-gray-400">{item.buyer} · {item.qty}斤</span>
                </div>
                <div className="text-right">
                  <span className="text-coral-500 font-bold">¥{item.price}/斤</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
