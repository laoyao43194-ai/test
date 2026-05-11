import { useEffect, useRef, useState } from 'react'
import { useBuyerStore } from '../store/buyerStore'
import { HARBOURS } from '../data/mockData'
import type { Harbour } from '../types'

export function useNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>(
    'Notification' in window ? Notification.permission : 'denied'
  )

  const requestPermission = async () => {
    if (!('Notification' in window)) return 'denied' as NotificationPermission
    const result = await Notification.requestPermission()
    setPermission(result)
    return result
  }

  return { permission, requestPermission }
}

export function useSimulatedFeed() {
  const { simulateNewLot, profile } = useBuyerStore()
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    // Simulate a new lot arriving every 25-40 seconds
    const scheduleNext = () => {
      const delay = 25000 + Math.random() * 15000
      intervalRef.current = setTimeout(() => {
        const preferredHarbours = profile.preferences.preferredHarbours
        // 60% chance it lands in a preferred harbour
        const usePreferred = Math.random() < 0.6 && preferredHarbours.length > 0
        const harbour: Harbour = usePreferred
          ? preferredHarbours[Math.floor(Math.random() * preferredHarbours.length)]
          : HARBOURS[Math.floor(Math.random() * HARBOURS.length)]
        simulateNewLot(harbour)
        scheduleNext()
      }, delay)
    }

    scheduleNext()

    return () => {
      if (intervalRef.current) clearTimeout(intervalRef.current)
    }
  }, [simulateNewLot, profile.preferences.preferredHarbours])
}

export function useRealtimePrices() {
  const { lots } = useBuyerStore()

  useEffect(() => {
    // Simulate minor price fluctuations every 8 seconds on active lots
    const interval = setInterval(() => {
      useBuyerStore.setState((state) => ({
        lots: state.lots.map((lot) => {
          if (lot.status === 'sold' || lot.status === 'reserved') return lot
          if (Math.random() < 0.3) {
            const fluctuation = (Math.random() - 0.4) * 0.2
            const newPrice = Math.max(
              lot.askingPricePerlb,
              parseFloat((lot.currentPricePerlb + fluctuation).toFixed(2))
            )
            return { ...lot, currentPricePerlb: newPrice }
          }
          return lot
        }),
      }))
    }, 8000)

    return () => clearInterval(interval)
  }, [lots.length])
}
