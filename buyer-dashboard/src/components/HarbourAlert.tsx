import { X, Anchor, ArrowRight } from 'lucide-react'
import type { Harbour } from '../types'
import { useBuyerStore } from '../store/buyerStore'

interface HarbourAlertProps {
  harbour: Harbour
  boatName: string
  lotId: string
  onDismiss: () => void
}

export function HarbourAlert({ harbour, boatName, lotId, onDismiss }: HarbourAlertProps) {
  const { setActiveFilter } = useBuyerStore()

  const handleView = () => {
    setActiveFilter(harbour)
    onDismiss()
    const el = document.getElementById(`lot-${lotId}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className="animate-slide-in flex items-center gap-3 bg-ocean-800/90 backdrop-blur-md 
                    border border-ocean-500/40 rounded-2xl px-4 py-3 shadow-2xl shadow-ocean-900/50
                    max-w-sm w-full">
      <div className="flex-shrink-0 w-10 h-10 bg-ocean-500/20 rounded-xl flex items-center justify-center">
        <Anchor size={20} className="text-ocean-300" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-bold leading-tight">New catch at {harbour}!</p>
        <p className="text-ocean-400 text-xs truncate">{boatName} just posted a lot</p>
      </div>
      <div className="flex items-center gap-1">
        <button
          onClick={handleView}
          className="text-ocean-400 hover:text-white text-xs flex items-center gap-1 
                     hover:bg-ocean-700/50 px-2 py-1.5 rounded-lg transition-all"
        >
          View
          <ArrowRight size={12} />
        </button>
        <button
          onClick={onDismiss}
          className="p-1.5 text-ocean-500 hover:text-white rounded-lg transition-colors"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
