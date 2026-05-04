import { create } from 'zustand'
import type { Lot, BuyerProfile, Notification, Harbour, BuyerPreferences } from '../types'
import { initialLots, generateNewLot } from '../data/mockData'

interface BuyerStore {
  // Data
  lots: Lot[]
  notifications: Notification[]
  profile: BuyerProfile
  
  // UI state
  activeFilter: 'all' | Harbour
  sortBy: 'time' | 'price' | 'grade' | 'new'
  showPreferences: boolean
  showNotifications: boolean
  isConnected: boolean
  
  // Actions
  placeBid: (lotId: string, increment: number) => void
  buyNow: (lotId: string) => void
  markNotificationRead: (id: string) => void
  markAllRead: () => void
  setActiveFilter: (filter: 'all' | Harbour) => void
  setSortBy: (sort: 'time' | 'price' | 'grade' | 'new') => void
  togglePreferences: () => void
  toggleNotifications: () => void
  togglePreferredHarbour: (harbour: Harbour) => void
  updatePreferences: (prefs: Partial<BuyerPreferences>) => void
  simulateNewLot: (harbour: Harbour) => void
  dismissLot: (lotId: string) => void
}

const defaultProfile: BuyerProfile = {
  id: 'buyer-001',
  name: 'Marcus Chen',
  company: 'Chen Seafood Co.',
  avatarInitials: 'MC',
  preferences: {
    preferredHarbours: ['Eastern Passage', 'Lunenburg'],
    notificationsEnabled: true,
    bidAlerts: true,
    landingAlerts: true,
    priceDropAlerts: true,
    maxPriceAlert: null,
  },
  activeBids: {},
}

function createNotification(lot: Lot, type: Notification['type']): Notification {
  const messages: Record<Notification['type'], { title: string; body: string }> = {
    new_lot: {
      title: `New lot at ${lot.harbour}`,
      body: `${lot.boatName} posted ${lot.weightLbs} lbs of Grade ${lot.grading.grade} lobster – $${lot.currentPricePerlb.toFixed(2)}/lb`,
    },
    bid_outbid: {
      title: 'You\'ve been outbid!',
      body: `Someone placed a higher bid on ${lot.boatName}'s lot. Current: $${lot.currentPricePerlb.toFixed(2)}/lb`,
    },
    lot_landing: {
      title: `Boat landing now at ${lot.harbour}`,
      body: `${lot.boatName} is arriving at wharf. Bidding closes in 10 minutes.`,
    },
    lot_sold: {
      title: 'Lot sold',
      body: `${lot.boatName}'s lot at ${lot.harbour} has been sold at $${lot.currentPricePerlb.toFixed(2)}/lb`,
    },
    price_drop: {
      title: 'Price dropped!',
      body: `${lot.boatName}'s lot dropped to $${lot.currentPricePerlb.toFixed(2)}/lb at ${lot.harbour}`,
    },
  }

  return {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    title: messages[type].title,
    body: messages[type].body,
    harbour: lot.harbour,
    lotId: lot.id,
    timestamp: new Date(),
    read: false,
  }
}

export const useBuyerStore = create<BuyerStore>((set, get) => ({
  lots: initialLots,
  notifications: [
    createNotification(initialLots[0], 'new_lot'),
    createNotification(initialLots[2], 'lot_landing'),
  ],
  profile: defaultProfile,
  activeFilter: 'all',
  sortBy: 'time',
  showPreferences: false,
  showNotifications: false,
  isConnected: true,

  placeBid: (lotId, increment) => {
    set((state) => {
      const lots = state.lots.map((lot) => {
        if (lot.id !== lotId) return lot
        const newPrice = parseFloat((lot.currentPricePerlb + increment).toFixed(2))
        return {
          ...lot,
          currentPricePerlb: newPrice,
          bidCount: lot.bidCount + 1,
          status: 'bidding_open' as const,
        }
      })

      const updatedProfile = {
        ...state.profile,
        activeBids: {
          ...state.profile.activeBids,
          [lotId]: (state.profile.activeBids[lotId] || 0) + increment,
        },
      }

      return { lots, profile: updatedProfile }
    })
  },

  buyNow: (lotId) => {
    set((state) => {
      const lots = state.lots.map((lot) => {
        if (lot.id !== lotId) return lot
        return { ...lot, status: 'sold' as const }
      })
      return { lots }
    })
  },

  markNotificationRead: (id) => {
    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      ),
    }))
  },

  markAllRead: () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    }))
  },

  setActiveFilter: (filter) => set({ activeFilter: filter }),

  setSortBy: (sort) => set({ sortBy: sort }),

  togglePreferences: () => set((state) => ({ showPreferences: !state.showPreferences })),

  toggleNotifications: () => set((state) => ({ showNotifications: !state.showNotifications })),

  togglePreferredHarbour: (harbour) => {
    set((state) => {
      const current = state.profile.preferences.preferredHarbours
      const updated = current.includes(harbour)
        ? current.filter((h) => h !== harbour)
        : [...current, harbour]
      return {
        profile: {
          ...state.profile,
          preferences: { ...state.profile.preferences, preferredHarbours: updated },
        },
      }
    })
  },

  updatePreferences: (prefs) => {
    set((state) => ({
      profile: {
        ...state.profile,
        preferences: { ...state.profile.preferences, ...prefs },
      },
    }))
  },

  simulateNewLot: (harbour) => {
    const newLot = generateNewLot(harbour)
    const state = get()
    const isPreferred = state.profile.preferences.preferredHarbours.includes(harbour)
    const lotWithPreferred = { ...newLot, isPreferred }

    set((state) => {
      const notification = createNotification(lotWithPreferred, 'new_lot')
      return {
        lots: [lotWithPreferred, ...state.lots],
        notifications: [notification, ...state.notifications],
      }
    })

    if (isPreferred && state.profile.preferences.notificationsEnabled) {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(createNotification(lotWithPreferred, 'new_lot').title, {
          body: createNotification(lotWithPreferred, 'new_lot').body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: newLot.id,
        })
      }
    }
  },

  dismissLot: (lotId) => {
    set((state) => ({
      lots: state.lots.filter((l) => l.id !== lotId),
    }))
  },
}))
