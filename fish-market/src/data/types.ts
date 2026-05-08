export type TrustLevel = "SUPER_TRUST" | "TRUSTED" | "NEUTRAL" | "BE_CAREFUL" | "BLACKLISTED";

export interface ReputationRecord {
  id: string;
  userId: string;
  date: string;
  type: "complaint" | "praise" | "deposit_deducted" | "late_payment" | "price_manipulation";
  description: string;
}

export interface Reputation {
  score: number; // 0-100
  trustLevel: TrustLevel;
  fulfillmentRate: number; // percentage
  completedDeals: number;
  blackListRecord: boolean;
  blackListCount: number;
  depositDeducted: number; // times
  priceManipulationCount: number;
  recentRecords: ReputationRecord[];
  depositBalance: number; // yuan
  depositRequired: number; // yuan
  joinedDate: string;
  lastActiveDate: string;
}

export interface User {
  id: string;
  name: string;
  avatar: string;
  role: "buyer" | "fisherman";
  location: string;
  reputation: Reputation;
  phone?: string;
}

export interface FishSpecies {
  name: string;
  unit: string;
}

export interface BidOffer {
  id: string;
  buyerId: string;
  fish: FishSpecies;
  pricePerUnit: number; // yuan
  quantity: number;
  totalAmount: number;
  depositGuaranteed: boolean;
  depositAmount: number;
  deadline: string;
  location: string;
  notes: string;
  createdAt: string;
  status: "open" | "matched" | "completed" | "cancelled";
}

export interface LeaderboardEntry {
  rank: number;
  user: User;
  listType: "red" | "black";
  badge?: string;
}
