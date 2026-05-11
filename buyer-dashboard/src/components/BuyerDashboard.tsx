import { useEffect, useState, useCallback } from 'react'
import { Toaster, toast } from 'react-hot-toast'
import { useBuyerStore } from '../store/buyerStore'
import { useSimulatedFeed, useRealtimePrices, useNotifications } from '../hooks/useNotifications'
import { Header } from './Header'
import { FilterBar } from './FilterBar'
import { LotCard } from './LotCard'
import { NotificationPanel } from './NotificationPanel'
import { PreferencesPanel } from './PreferencesPanel'
import { HarbourAlert } from './HarbourAlert'
import { EmptyState } from './EmptyState'
import type { Lot, Harbour } from '../types'

interface PendingAlert {
  id: string
  harbour: Harbour
  boatName: string
  lotId: string
}

function sortLots(lots: Lot[], sortBy: string): Lot[] {
  return [...lots].sort((a, b) => {
    if (a.status === 'sold' && b.status !== 'sold') return 1
    if (a.status !== 'sold' && b.status === 'sold') return -1

    switch (sortBy) {
      case 'time':
        return a.estimatedLandingTime.getTime() - b.estimatedLandingTime.getTime()
      case 'price':
        return b.currentPricePerlb - a.currentPricePerlb
      case 'grade': {
        const gradeOrder = { 'A+': 0, 'A': 1, 'B+': 2, 'B': 3, 'C': 4 }
        return gradeOrder[a.grading.grade] - gradeOrder[b.grading.grade]
      }
      case 'new':
        return b.postedAt.getTime() - a.postedAt.getTime()
      default:
        return 0
    }
  })
}

export function BuyerDashboard() {
  const {
    lots,
    showNotifications,
    showPreferences,
    activeFilter,
    sortBy,
    profile,
  } = useBuyerStore()

  const [pendingAlerts, setPendingAlerts] = useState<PendingAlert[]>([])
  const { requestPermission } = useNotifications()

  // Real-time hooks
  useSimulatedFeed()
  useRealtimePrices()

  // Watch for new preferred-harbour lots and show alerts
  const previousLotsRef = useState<Set<string>>(new Set(lots.map((l) => l.id)))[0]

  useEffect(() => {
    const currentIds = new Set(lots.map((l) => l.id))
    lots.forEach((lot) => {
      if (
        !previousLotsRef.has(lot.id) &&
        profile.preferences.preferredHarbours.includes(lot.harbour) &&
        lot.isNew
      ) {
        const alertId = `alert-${lot.id}`
        setPendingAlerts((prev) => [
          { id: alertId, harbour: lot.harbour, boatName: lot.boatName, lotId: lot.id },
          ...prev.slice(0, 2),
        ])

        toast.custom(
          (t) => (
            <div className={t.visible ? 'animate-slide-in' : 'animate-fade-in opacity-0'}>
              <div className="flex items-center gap-2 bg-ocean-800/90 border border-ocean-500/40 
                              rounded-xl px-4 py-3 shadow-xl">
                <span className="text-lg">🦞</span>
                <div>
                  <p className="text-white text-sm font-bold">New lot at {lot.harbour}!</p>
                  <p className="text-ocean-400 text-xs">{lot.boatName} – Grade {lot.grading.grade}</p>
                </div>
              </div>
            </div>
          ),
          { duration: 5000, position: 'top-right' }
        )
      }
    })
    currentIds.forEach((id) => previousLotsRef.add(id))
  }, [lots, profile.preferences.preferredHarbours, previousLotsRef])

  // Request browser notification permission on first load
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      const timer = setTimeout(() => requestPermission(), 3000)
      return () => clearTimeout(timer)
    }
  }, [requestPermission])

  const dismissAlert = useCallback((id: string) => {
    setPendingAlerts((prev) => prev.filter((a) => a.id !== id))
  }, [])

  // Filter and sort lots
  const filteredLots = sortLots(
    lots.filter((lot) => activeFilter === 'all' || lot.harbour === activeFilter),
    sortBy
  )

  const activeLots = filteredLots.filter((l) => l.status !== 'sold')
  const soldLots = filteredLots.filter((l) => l.status === 'sold')

  return (
    <div className="min-h-screen bg-ocean-950">
      {/* Toast notifications */}
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: 'transparent',
            border: 'none',
            boxShadow: 'none',
            padding: 0,
          },
        }}
      />

      {/* Floating harbour alerts */}
      {pendingAlerts.length > 0 && (
        <div className="fixed bottom-6 left-4 right-4 z-50 flex flex-col gap-2 items-center pointer-events-none">
          {pendingAlerts.map((alert) => (
            <div key={alert.id} className="pointer-events-auto w-full max-w-sm">
              <HarbourAlert
                harbour={alert.harbour}
                boatName={alert.boatName}
                lotId={alert.lotId}
                onDismiss={() => dismissAlert(alert.id)}
              />
            </div>
          ))}
        </div>
      )}

      {/* Header */}
      <Header />

      {/* Filter bar */}
      <FilterBar />

      {/* Main content */}
      <main className="max-w-2xl mx-auto px-4 py-6">
        {filteredLots.length === 0 ? (
          <EmptyState isFiltered={activeFilter !== 'all'} />
        ) : (
          <div className="space-y-6">
            {/* Active lots section */}
            {activeLots.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-seafoam-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-seafoam-400" />
                  </span>
                  <h2 className="text-white font-bold">Active Lots</h2>
                  <span className="text-ocean-500 text-sm">({activeLots.length})</span>
                </div>
                <div className="space-y-4">
                  {activeLots.map((lot) => (
                    <div key={lot.id} id={`lot-${lot.id}`}>
                      <LotCard lot={lot} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sold lots section */}
            {soldLots.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4 mt-6">
                  <span className="h-2.5 w-2.5 rounded-full bg-gray-600" />
                  <h2 className="text-ocean-500 font-semibold text-sm">Recently Sold</h2>
                  <span className="text-ocean-600 text-xs">({soldLots.length})</span>
                </div>
                <div className="space-y-4">
                  {soldLots.map((lot) => (
                    <div key={lot.id} id={`lot-${lot.id}`}>
                      <LotCard lot={lot} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Overlays */}
      {showNotifications && <NotificationPanel />}
      {showPreferences && <PreferencesPanel />}
    </div>
  )
}
