import type { User, BidOffer, LeaderboardEntry } from "./types";

export const CURRENT_USER_ID = "f001";

const makeRecord = (
  id: string,
  userId: string,
  date: string,
  type: "complaint" | "praise" | "deposit_deducted" | "late_payment" | "price_manipulation",
  description: string
) => ({ id, userId, date, type, description });

export const BUYERS: User[] = [
  {
    id: "b001",
    name: "陈海鲜",
    avatar: "🦀",
    role: "buyer",
    location: "广州黄沙水产市场",
    phone: "138****8801",
    reputation: {
      score: 97,
      trustLevel: "SUPER_TRUST",
      fulfillmentRate: 99,
      completedDeals: 312,
      blackListRecord: false,
      blackListCount: 0,
      depositDeducted: 0,
      priceManipulationCount: 0,
      depositBalance: 50000,
      depositRequired: 10000,
      joinedDate: "2021-03-15",
      lastActiveDate: "2026-05-07",
      recentRecords: [
        makeRecord("r1", "b001", "2026-05-01", "praise", "提前付款，加价收货，非常守信"),
        makeRecord("r2", "b001", "2026-04-20", "praise", "量大价格合理，全程顺畅"),
      ],
    },
  },
  {
    id: "b002",
    name: "张水产",
    avatar: "🐟",
    role: "buyer",
    location: "深圳福田水产批发",
    phone: "135****6622",
    reputation: {
      score: 91,
      trustLevel: "SUPER_TRUST",
      fulfillmentRate: 96,
      completedDeals: 178,
      blackListRecord: false,
      blackListCount: 0,
      depositDeducted: 1,
      priceManipulationCount: 0,
      depositBalance: 30000,
      depositRequired: 10000,
      joinedDate: "2022-07-01",
      lastActiveDate: "2026-05-06",
      recentRecords: [
        makeRecord("r3", "b002", "2026-04-15", "praise", "准时收货，结款迅速"),
      ],
    },
  },
  {
    id: "b003",
    name: "王大虾",
    avatar: "🦐",
    role: "buyer",
    location: "珠海斗门农贸市场",
    phone: "152****3391",
    reputation: {
      score: 78,
      trustLevel: "TRUSTED",
      fulfillmentRate: 88,
      completedDeals: 54,
      blackListRecord: false,
      blackListCount: 0,
      depositDeducted: 1,
      priceManipulationCount: 1,
      depositBalance: 15000,
      depositRequired: 10000,
      joinedDate: "2023-11-10",
      lastActiveDate: "2026-05-04",
      recentRecords: [
        makeRecord("r4", "b003", "2026-03-10", "complaint", "到货后以品质为由压价约8%"),
      ],
    },
  },
  {
    id: "b004",
    name: "刘海货",
    avatar: "🐡",
    role: "buyer",
    location: "汕头潮阳水产",
    phone: "189****4456",
    reputation: {
      score: 42,
      trustLevel: "BE_CAREFUL",
      fulfillmentRate: 71,
      completedDeals: 28,
      blackListRecord: true,
      blackListCount: 2,
      depositDeducted: 2,
      priceManipulationCount: 3,
      depositBalance: 5000,
      depositRequired: 10000,
      joinedDate: "2024-05-20",
      lastActiveDate: "2026-04-28",
      recentRecords: [
        makeRecord("r5", "b004", "2026-04-10", "price_manipulation", "货到码头强行压价15%，拒绝协商"),
        makeRecord("r6", "b004", "2026-03-05", "deposit_deducted", "拒绝收货，保证金已扣除"),
        makeRecord("r7", "b004", "2026-01-18", "late_payment", "拖延付款20天，需多次催促"),
      ],
    },
  },
  {
    id: "b005",
    name: "郑渔港",
    avatar: "🦑",
    role: "buyer",
    location: "湛江霞山水产",
    phone: "177****2278",
    reputation: {
      score: 18,
      trustLevel: "BLACKLISTED",
      fulfillmentRate: 45,
      completedDeals: 12,
      blackListRecord: true,
      blackListCount: 5,
      depositDeducted: 4,
      priceManipulationCount: 5,
      depositBalance: 0,
      depositRequired: 20000,
      joinedDate: "2024-09-01",
      lastActiveDate: "2026-03-15",
      recentRecords: [
        makeRecord("r8", "b005", "2026-03-10", "price_manipulation", "虚假报价，验货后强压价30%"),
        makeRecord("r9", "b005", "2026-02-20", "deposit_deducted", "连续两次爽约，保证金清零"),
        makeRecord("r10", "b005", "2026-01-05", "complaint", "恶意投诉竞争对手渔民"),
      ],
    },
  },
  {
    id: "b006",
    name: "孙海味",
    avatar: "🦞",
    role: "buyer",
    location: "北海银海水产",
    phone: "136****9933",
    reputation: {
      score: 83,
      trustLevel: "TRUSTED",
      fulfillmentRate: 92,
      completedDeals: 95,
      blackListRecord: false,
      blackListCount: 0,
      depositDeducted: 0,
      priceManipulationCount: 0,
      depositBalance: 25000,
      depositRequired: 10000,
      joinedDate: "2022-12-01",
      lastActiveDate: "2026-05-07",
      recentRecords: [
        makeRecord("r11", "b006", "2026-05-02", "praise", "按时结款，合作愉快"),
      ],
    },
  },
];

export const FISHERMEN: User[] = [
  {
    id: "f001",
    name: "林老渔",
    avatar: "🎣",
    role: "fisherman",
    location: "阳江海陵岛",
    reputation: {
      score: 95,
      trustLevel: "SUPER_TRUST",
      fulfillmentRate: 98,
      completedDeals: 203,
      blackListRecord: false,
      blackListCount: 0,
      depositDeducted: 0,
      priceManipulationCount: 0,
      depositBalance: 0,
      depositRequired: 0,
      joinedDate: "2020-08-10",
      lastActiveDate: "2026-05-08",
      recentRecords: [
        makeRecord("r20", "f001", "2026-05-05", "praise", "货品新鲜，按约定时间靠港"),
        makeRecord("r21", "f001", "2026-04-22", "praise", "重量足斤足两，买家满意"),
      ],
    },
  },
  {
    id: "f002",
    name: "吴船长",
    avatar: "⚓",
    role: "fisherman",
    location: "茂名电城港",
    reputation: {
      score: 99,
      trustLevel: "SUPER_TRUST",
      fulfillmentRate: 100,
      completedDeals: 450,
      blackListRecord: false,
      blackListCount: 0,
      depositDeducted: 0,
      priceManipulationCount: 0,
      depositBalance: 0,
      depositRequired: 0,
      joinedDate: "2019-01-05",
      lastActiveDate: "2026-05-07",
      recentRecords: [
        makeRecord("r22", "f002", "2026-05-06", "praise", "老师傅，十年如一日，品质稳定"),
        makeRecord("r23", "f002", "2026-04-30", "praise", "提前一天通知靠港，非常专业"),
      ],
    },
  },
];

export const BID_OFFERS: BidOffer[] = [
  {
    id: "bid001",
    buyerId: "b001",
    fish: { name: "带鱼", unit: "斤" },
    pricePerUnit: 14.5,
    quantity: 500,
    totalAmount: 7250,
    depositGuaranteed: true,
    depositAmount: 2000,
    deadline: "2026-05-10",
    location: "广州黄沙水产市场",
    notes: "需要新鲜带鱼，当天捕捞优先",
    createdAt: "2026-05-08T06:00:00Z",
    status: "open",
  },
  {
    id: "bid002",
    buyerId: "b002",
    fish: { name: "鲈鱼", unit: "斤" },
    pricePerUnit: 28,
    quantity: 200,
    totalAmount: 5600,
    depositGuaranteed: true,
    depositAmount: 1500,
    deadline: "2026-05-09",
    location: "深圳福田水产批发",
    notes: "要求活鱼，重量1-2斤/条",
    createdAt: "2026-05-08T07:30:00Z",
    status: "open",
  },
  {
    id: "bid003",
    buyerId: "b003",
    fish: { name: "对虾", unit: "斤" },
    pricePerUnit: 35,
    quantity: 300,
    totalAmount: 10500,
    depositGuaranteed: false,
    depositAmount: 0,
    deadline: "2026-05-11",
    location: "珠海斗门农贸市场",
    notes: "大虾优先，每斤不低于8条",
    createdAt: "2026-05-08T08:15:00Z",
    status: "open",
  },
  {
    id: "bid004",
    buyerId: "b004",
    fish: { name: "马鲛鱼", unit: "斤" },
    pricePerUnit: 22,
    quantity: 400,
    totalAmount: 8800,
    depositGuaranteed: true,
    depositAmount: 1000,
    deadline: "2026-05-10",
    location: "汕头潮阳水产",
    notes: "要求整条，不接受破损",
    createdAt: "2026-05-08T09:00:00Z",
    status: "open",
  },
  {
    id: "bid005",
    buyerId: "b006",
    fish: { name: "石斑鱼", unit: "斤" },
    pricePerUnit: 65,
    quantity: 100,
    totalAmount: 6500,
    depositGuaranteed: true,
    depositAmount: 3000,
    deadline: "2026-05-12",
    location: "北海银海水产",
    notes: "活鱼，重量2-3斤/条",
    createdAt: "2026-05-08T10:00:00Z",
    status: "open",
  },
  {
    id: "bid006",
    buyerId: "b005",
    fish: { name: "黄花鱼", unit: "斤" },
    pricePerUnit: 18,
    quantity: 600,
    totalAmount: 10800,
    depositGuaranteed: false,
    depositAmount: 0,
    deadline: "2026-05-09",
    location: "湛江霞山水产",
    notes: "量大优先",
    createdAt: "2026-05-08T05:30:00Z",
    status: "open",
  },
];

export const RED_LIST: LeaderboardEntry[] = [
  { rank: 1, user: BUYERS[1], listType: "red", badge: "铂金诚信" }, // 张水产 score 91
  { rank: 2, user: BUYERS[5], listType: "red", badge: "金牌信誉" }, // 孙海味 score 83
  { rank: 3, user: BUYERS[2], listType: "red" }, // 王大虾 score 78
];

// Build RED list with top fishermen first, then buyers
export const RED_LIST_FULL: LeaderboardEntry[] = [
  { rank: 1, user: FISHERMEN[1], listType: "red", badge: "年度之星" },
  { rank: 2, user: FISHERMEN[0], listType: "red", badge: "金牌渔民" },
  { rank: 3, user: BUYERS[0], listType: "red", badge: "年度之星" },
  { rank: 4, user: BUYERS[1], listType: "red", badge: "铂金诚信" },
  { rank: 5, user: BUYERS[5], listType: "red", badge: "金牌信誉" },
  { rank: 6, user: BUYERS[2], listType: "red" },
];

export const BLACK_LIST_FULL: LeaderboardEntry[] = [
  { rank: 1, user: BUYERS[4], listType: "black" },
  { rank: 2, user: BUYERS[3], listType: "black" },
];

export const getBuyerById = (id: string): User | undefined =>
  BUYERS.find((b) => b.id === id);

export const getBidOffers = (): BidOffer[] => BID_OFFERS;

export const getTrustTagLabel = (score: number, blackListRecord: boolean): string => {
  if (blackListRecord && score < 30) return "高危买家";
  if (blackListRecord) return "观察名单";
  if (score >= 90) return "超级诚信";
  if (score >= 80) return "优质买家";
  if (score >= 60) return "普通买家";
  return "谨慎交易";
};
