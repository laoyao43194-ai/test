export type LobsterGrade = 'A+' | 'A' | 'B+' | 'B' | 'C'

export type LotStatus =
  | 'landing_soon'
  | 'at_wharf'
  | 'bidding_open'
  | 'sold'
  | 'reserved'

export type Harbour =
  | 'Eastern Passage'
  | 'Lunenburg'
  | 'Digby'
  | 'Yarmouth'
  | 'Canso'
  | 'Pictou'
  | 'Shelburne'
  | 'Lockeport'

export interface AIGradingResult {
  grade: LobsterGrade
  confidence: number
  averageWeightLbs: number
  totalCount: number
  hardShellRatio: number
  softShellRatio: number
  berried: number
  culls: number
  notes: string[]
}

export interface Lot {
  id: string
  boatName: string
  captainName: string
  harbour: Harbour
  photoUrl: string
  photoAlt: string
  status: LotStatus
  grading: AIGradingResult
  estimatedLandingTime: Date
  weightLbs: number
  currentPricePerlb: number
  askingPricePerlb: number
  buyNowPricePerlb: number
  bidCount: number
  postedAt: Date
  catchArea: string
  isPreferred?: boolean
  isNew?: boolean
}

export interface BidAction {
  lotId: string
  increment: 0.10 | 0.50 | 1.00
}

export interface BuyNowAction {
  lotId: string
}

export interface Notification {
  id: string
  type: 'new_lot' | 'bid_outbid' | 'lot_landing' | 'lot_sold' | 'price_drop'
  title: string
  body: string
  harbour: Harbour
  lotId: string
  timestamp: Date
  read: boolean
}

export interface BuyerPreferences {
  preferredHarbours: Harbour[]
  notificationsEnabled: boolean
  bidAlerts: boolean
  landingAlerts: boolean
  priceDropAlerts: boolean
  maxPriceAlert: number | null
}

export interface BuyerProfile {
  id: string
  name: string
  company: string
  avatarInitials: string
  preferences: BuyerPreferences
  activeBids: Record<string, number>
}
