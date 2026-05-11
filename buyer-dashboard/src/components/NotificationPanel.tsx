import { Bell, BellOff, CheckCheck, MapPin, X } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { useBuyerStore } from '../store/buyerStore'
import type { Notification } from '../types'

const NOTIF_ICONS: Record<Notification['type'], string> = {
  new_lot: '🦞',
  bid_outbid: '⚡',
  lot_landing: '⚓',
  lot_sold: '🤝',
  price_drop: '📉',
}

function NotificationItem({ notification }: { notification: Notification }) {
  const { markNotificationRead } = useBuyerStore()

  return (
    <button
      onClick={() => markNotificationRead(notification.id)}
      className={`w-full text-left p-3 rounded-xl transition-all duration-200 hover:bg-ocean-800/50
        ${notification.read ? 'opacity-60' : 'bg-ocean-800/30'}`}
    >
      <div className="flex items-start gap-3">
        <span className="text-xl mt-0.5">{NOTIF_ICONS[notification.type]}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <p className={`text-sm font-semibold truncate ${notification.read ? 'text-ocean-400' : 'text-white'}`}>
              {notification.title}
            </p>
            {!notification.read && (
              <span className="w-2 h-2 bg-ocean-400 rounded-full flex-shrink-0" />
            )}
          </div>
          <p className="text-xs text-ocean-400 leading-relaxed line-clamp-2">
            {notification.body}
          </p>
          <div className="flex items-center gap-1.5 mt-1.5">
            <MapPin size={10} className="text-ocean-500" />
            <span className="text-xs text-ocean-500">{notification.harbour}</span>
            <span className="text-ocean-600 text-xs">·</span>
            <span className="text-xs text-ocean-500">
              {formatDistanceToNow(notification.timestamp, { addSuffix: true })}
            </span>
          </div>
        </div>
      </div>
    </button>
  )
}

export function NotificationPanel() {
  const { notifications, markAllRead, toggleNotifications, profile } = useBuyerStore()
  const unreadCount = notifications.filter((n) => !n.read).length

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end p-4 pt-16">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-ocean-950/60 backdrop-blur-sm"
        onClick={toggleNotifications}
      />

      {/* Panel */}
      <div className="relative w-full max-w-sm glass-card shadow-2xl animate-slide-in max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-ocean-800/50">
          <div className="flex items-center gap-2">
            {profile.preferences.notificationsEnabled ? (
              <Bell size={18} className="text-ocean-300" />
            ) : (
              <BellOff size={18} className="text-ocean-500" />
            )}
            <h2 className="font-bold text-white">Notifications</h2>
            {unreadCount > 0 && (
              <span className="bg-coral-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs text-ocean-400 hover:text-ocean-200 transition-colors"
              >
                <CheckCheck size={14} />
                Mark all read
              </button>
            )}
            <button
              onClick={toggleNotifications}
              className="p-1 rounded-lg text-ocean-400 hover:text-white hover:bg-ocean-800/50 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Notification list */}
        <div className="overflow-y-auto flex-1 p-3 space-y-1">
          {notifications.length === 0 ? (
            <div className="text-center py-12">
              <Bell size={32} className="mx-auto text-ocean-700 mb-3" />
              <p className="text-ocean-500 text-sm">No notifications yet</p>
              <p className="text-ocean-600 text-xs mt-1">
                You'll hear when lots land in your preferred harbours
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <NotificationItem key={n.id} notification={n} />
            ))
          )}
        </div>

        {/* Footer hint */}
        <div className="p-3 border-t border-ocean-800/50">
          <p className="text-center text-xs text-ocean-600">
            Watching: {profile.preferences.preferredHarbours.join(', ') || 'No harbours selected'}
          </p>
        </div>
      </div>
    </div>
  )
}
