import { Bell, Settings, Wifi, WifiOff, ChevronDown } from 'lucide-react'
import { useBuyerStore } from '../store/buyerStore'

export function Header() {
  const {
    profile,
    notifications,
    toggleNotifications,
    togglePreferences,
    isConnected,
  } = useBuyerStore()

  const unreadCount = notifications.filter((n) => !n.read).length

  return (
    <header className="sticky top-0 z-40 bg-ocean-950/80 backdrop-blur-xl border-b border-ocean-800/40">
      <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
        {/* Logo + Live indicator */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-ocean-400 to-ocean-600 rounded-lg flex items-center justify-center shadow-lg">
              <span className="text-white text-sm">🦞</span>
            </div>
            <div>
              <p className="text-white font-bold text-sm leading-none">LobsterMarket</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                {isConnected ? (
                  <>
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-seafoam-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-seafoam-400" />
                    </span>
                    <span className="text-seafoam-400 text-xs font-medium">LIVE</span>
                  </>
                ) : (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-coral-500" />
                    <span className="text-coral-400 text-xs">Offline</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-2">
          {/* Connection status */}
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-ocean-500">
            {isConnected ? (
              <Wifi size={13} className="text-seafoam-500" />
            ) : (
              <WifiOff size={13} className="text-coral-500" />
            )}
          </div>

          {/* Notifications button */}
          <button
            onClick={toggleNotifications}
            className="relative p-2 rounded-xl text-ocean-400 hover:text-white hover:bg-ocean-800/50 transition-all"
          >
            <Bell size={20} />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-coral-500 text-white 
                             text-[10px] font-bold rounded-full flex items-center justify-center px-1 border border-ocean-950">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Preferences button */}
          <button
            onClick={togglePreferences}
            className="p-2 rounded-xl text-ocean-400 hover:text-white hover:bg-ocean-800/50 transition-all"
          >
            <Settings size={20} />
          </button>

          {/* Avatar */}
          <button className="flex items-center gap-2 pl-2 border-l border-ocean-800/50 ml-1">
            <div className="w-8 h-8 bg-gradient-to-br from-ocean-400 to-ocean-700 rounded-full flex items-center justify-center text-xs font-bold text-white shadow">
              {profile.avatarInitials}
            </div>
            <ChevronDown size={14} className="text-ocean-500 hidden sm:block" />
          </button>
        </div>
      </div>
    </header>
  )
}
