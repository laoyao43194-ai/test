import { X, Bell, MapPin, TrendingDown, Anchor, DollarSign } from 'lucide-react'
import { useBuyerStore } from '../store/buyerStore'
import { HARBOURS } from '../data/mockData'
import { useNotifications } from '../hooks/useNotifications'

export function PreferencesPanel() {
  const { profile, togglePreferences, togglePreferredHarbour, updatePreferences, simulateNewLot } =
    useBuyerStore()
  const { permission, requestPermission } = useNotifications()
  const prefs = profile.preferences

  const handleEnableNotifications = async () => {
    if (permission !== 'granted') {
      await requestPermission()
    }
    updatePreferences({ notificationsEnabled: !prefs.notificationsEnabled })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-ocean-950/70 backdrop-blur-sm"
        onClick={togglePreferences}
      />

      {/* Panel */}
      <div className="relative w-full max-w-lg glass-card shadow-2xl animate-slide-in max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-ocean-800/50 sticky top-0 bg-ocean-900/80 backdrop-blur-md rounded-t-2xl">
          <div>
            <h2 className="text-lg font-bold text-white">Notification Preferences</h2>
            <p className="text-xs text-ocean-400 mt-0.5">
              Get alerts when boats post catches in your harbours
            </p>
          </div>
          <button
            onClick={togglePreferences}
            className="p-2 rounded-xl text-ocean-400 hover:text-white hover:bg-ocean-800/50 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Master notification toggle */}
          <div className="flex items-center justify-between p-4 bg-ocean-900/50 rounded-xl">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-ocean-800/50 rounded-lg">
                <Bell size={18} className="text-ocean-300" />
              </div>
              <div>
                <p className="font-semibold text-white text-sm">Push Notifications</p>
                <p className="text-xs text-ocean-500">
                  {permission === 'denied'
                    ? 'Blocked in browser settings'
                    : permission === 'granted'
                    ? 'Permission granted'
                    : 'Click to enable'}
                </p>
              </div>
            </div>
            <button
              onClick={handleEnableNotifications}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200
                ${prefs.notificationsEnabled && permission === 'granted' ? 'bg-ocean-500' : 'bg-ocean-800'}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-lg transition-transform duration-200
                  ${prefs.notificationsEnabled && permission === 'granted' ? 'translate-x-6' : 'translate-x-1'}`}
              />
            </button>
          </div>

          {/* Preferred Harbours */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <MapPin size={16} className="text-ocean-400" />
              <h3 className="font-semibold text-white text-sm">Preferred Harbours</h3>
            </div>
            <p className="text-xs text-ocean-500 mb-3">
              You'll be notified immediately when a new catch is posted in these harbours
            </p>
            <div className="grid grid-cols-2 gap-2">
              {HARBOURS.map((harbour) => {
                const isSelected = prefs.preferredHarbours.includes(harbour)
                return (
                  <button
                    key={harbour}
                    onClick={() => togglePreferredHarbour(harbour)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium
                      transition-all duration-150 text-left
                      ${isSelected
                        ? 'bg-ocean-500/20 border-ocean-500/60 text-ocean-200'
                        : 'bg-ocean-900/30 border-ocean-800/50 text-ocean-500 hover:border-ocean-600/50 hover:text-ocean-300'
                      }`}
                  >
                    <Anchor
                      size={14}
                      className={isSelected ? 'text-ocean-400' : 'text-ocean-700'}
                    />
                    {harbour}
                    {isSelected && (
                      <span className="ml-auto w-2 h-2 bg-ocean-400 rounded-full" />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Alert types */}
          <div>
            <h3 className="font-semibold text-white text-sm mb-3">Alert Types</h3>
            <div className="space-y-2">
              {[
                {
                  key: 'bidAlerts' as const,
                  icon: <TrendingDown size={16} className="text-coral-400" />,
                  label: 'Outbid Alerts',
                  desc: 'When someone bids higher than you',
                },
                {
                  key: 'landingAlerts' as const,
                  icon: <Anchor size={16} className="text-seafoam-400" />,
                  label: 'Landing Alerts',
                  desc: 'When a preferred boat arrives at wharf',
                },
                {
                  key: 'priceDropAlerts' as const,
                  icon: <DollarSign size={16} className="text-amber-400" />,
                  label: 'Price Drop Alerts',
                  desc: 'When asking price decreases on watched lots',
                },
              ].map(({ key, icon, label, desc }) => (
                <div
                  key={key}
                  className="flex items-center justify-between p-3 bg-ocean-900/30 rounded-xl"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-1.5 bg-ocean-800/50 rounded-lg">{icon}</div>
                    <div>
                      <p className="text-sm font-medium text-white">{label}</p>
                      <p className="text-xs text-ocean-500">{desc}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => updatePreferences({ [key]: !prefs[key] })}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200
                      ${prefs[key] ? 'bg-ocean-500' : 'bg-ocean-800'}`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform duration-200
                        ${prefs[key] ? 'translate-x-5' : 'translate-x-0.5'}`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Test notification section */}
          <div className="border-t border-ocean-800/50 pt-4">
            <h3 className="font-semibold text-white text-sm mb-3">Simulate Live Feed</h3>
            <div className="grid grid-cols-2 gap-2">
              {prefs.preferredHarbours.slice(0, 4).map((harbour) => (
                <button
                  key={harbour}
                  onClick={() => {
                    simulateNewLot(harbour)
                    togglePreferences()
                  }}
                  className="btn-primary text-xs py-2"
                >
                  New lot @ {harbour.split(' ')[0]}
                </button>
              ))}
              {prefs.preferredHarbours.length === 0 && (
                <p className="col-span-2 text-ocean-600 text-xs text-center py-2">
                  Select harbours above to test notifications
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
