import { useNavigate } from "react-router-dom";
import { FISHERMEN } from "../data/mockData";
import ScoreRing from "../components/ScoreRing";
import ReputationBadge from "../components/ReputationBadge";

const currentUser = FISHERMEN[0]; // Lin Lao Yu — the logged-in fisherman
const rep = currentUser.reputation;

const SCORE_TIPS: { min: number; max: number; text: string; color: string }[] = [
  { min: 90, max: 100, text: "诚信之星！您是码头最受信赖的合作伙伴。", color: "text-emerald-700" },
  { min: 80, max: 89, text: "优秀！继续保持，离诚信之星只差一步。", color: "text-sky-700" },
  { min: 60, max: 79, text: "良好。提升准时交货率可进一步提高分数。", color: "text-amber-700" },
  { min: 0, max: 59, text: "警告：诚信分偏低，可能影响接单机会。", color: "text-red-700" },
];

const getTip = (score: number) =>
  SCORE_TIPS.find((t) => score >= t.min && score <= t.max)!;

const RECORD_ICON: Record<string, string> = {
  praise: "⭐",
  complaint: "📋",
  deposit_deducted: "💸",
  late_payment: "🕐",
  price_manipulation: "⚠️",
};

const RECORD_LABEL: Record<string, string> = {
  praise: "好评",
  complaint: "投诉",
  deposit_deducted: "扣除保证金",
  late_payment: "迟到付款",
  price_manipulation: "压价举报",
};

const HOW_TO_IMPROVE = [
  "📦 准时靠港，减少延误",
  "⚖ 足斤足两，货品新鲜",
  "📞 及时沟通，提前通知变化",
  "✍ 完成交易后邀请买家评价",
];

export default function Profile() {
  const navigate = useNavigate();
  const tip = getTip(rep.score);

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header */}
      <div className="bg-gradient-to-br from-ocean-700 to-ocean-500 pt-12 pb-16 px-4">
        <div className="max-w-md mx-auto flex items-center gap-4">
          <div className="text-4xl bg-white/20 rounded-2xl p-3">{currentUser.avatar}</div>
          <div>
            <h1 className="text-white text-xl font-bold">{currentUser.name}</h1>
            <p className="text-ocean-200 text-sm">{currentUser.location}</p>
            <div className="mt-1">
              <ReputationBadge
                score={rep.score}
                trustLevel={rep.trustLevel}
                size="sm"
                showScore={false}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-md mx-auto px-4 -mt-8 space-y-4">
        {/* Score card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">我的诚信积分</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-4xl font-bold text-emerald-600">{rep.score}</span>
                <span className="text-gray-400 text-sm">/ 100</span>
              </div>
            </div>
            <ScoreRing score={rep.score} size={72} strokeWidth={7} />
          </div>

          {/* Progress bar */}
          <div className="h-2 bg-gray-100 rounded-full overflow-hidden mb-2">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 rounded-full transition-all duration-700"
              style={{ width: `${rep.score}%` }}
            />
          </div>

          <p className={`text-sm font-medium ${tip.color}`}>{tip.text}</p>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { label: "完成交易", value: `${rep.completedDeals}`, unit: "单" },
              { label: "履约率", value: `${rep.fulfillmentRate}%`, unit: "" },
              { label: "加入时间", value: rep.joinedDate.substring(0, 7), unit: "" },
            ].map((item) => (
              <div key={item.label} className="bg-gray-50 rounded-xl p-3 text-center">
                <p className="text-xs text-gray-400">{item.label}</p>
                <p className="font-bold text-gray-800 text-sm mt-0.5">
                  {item.value}
                  {item.unit && <span className="text-gray-400 font-normal text-xs ml-0.5">{item.unit}</span>}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Deposit status */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-lg">🔒</span>
            <span className="font-bold text-gray-800">保证金账户</span>
          </div>

          <div className="flex items-center justify-between bg-emerald-50 rounded-xl p-4 mb-3">
            <div>
              <p className="text-xs text-gray-500">当前余额</p>
              <p className="text-3xl font-bold text-emerald-600 mt-0.5">
                ¥{rep.depositBalance.toLocaleString()}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500">系统要求</p>
              <p className="text-sm font-semibold text-gray-600 mt-0.5">¥{rep.depositRequired.toLocaleString()}</p>
              <p className="text-xs text-emerald-600 font-medium mt-0.5">✓ 已达标</p>
            </div>
          </div>

          <p className="text-xs text-gray-400">
            保证金越高，竞价排名越靠前，买家优先选择有保证金担保的渔民。
          </p>
        </div>

        {/* Recent records */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-lg">📋</span>
            <span className="font-bold text-gray-800">近期交易记录</span>
          </div>

          {rep.recentRecords.length > 0 ? (
            <div className="space-y-3">
              {rep.recentRecords.map((rec) => (
                <div key={rec.id} className="flex items-start gap-3">
                  <span className="text-xl mt-0.5">{RECORD_ICON[rec.type]}</span>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        rec.type === "praise" ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-600"
                      }`}>
                        {RECORD_LABEL[rec.type]}
                      </span>
                      <span className="text-xs text-gray-400">{rec.date}</span>
                    </div>
                    <p className="text-sm text-gray-700 mt-1">{rec.description}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400 text-center py-4">暂无交易记录</p>
          )}
        </div>

        {/* How to improve */}
        <div className="bg-ocean-50 rounded-2xl border border-ocean-100 p-5">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-lg">💡</span>
            <span className="font-bold text-ocean-800">如何提升诚信分</span>
          </div>
          <div className="space-y-2">
            {HOW_TO_IMPROVE.map((tip) => (
              <p key={tip} className="text-sm text-ocean-700">{tip}</p>
            ))}
          </div>
        </div>

        {/* Quick links */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {[
            { label: "查看完整红黑榜", icon: "🏆", action: () => navigate("/leaderboard") },
            { label: "当前开放报价", icon: "🐟", action: () => navigate("/bidding") },
          ].map((item, idx) => (
            <button
              key={item.label}
              onClick={item.action}
              className={`w-full flex items-center justify-between px-4 py-3.5 hover:bg-gray-50 transition-colors ${
                idx < 1 ? "border-b border-gray-100" : ""
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-lg">{item.icon}</span>
                <span className="text-sm font-medium text-gray-700">{item.label}</span>
              </div>
              <span className="text-gray-300 text-lg">›</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
