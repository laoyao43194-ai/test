import { Anchor, Star } from 'lucide-react'
import { useBuyerStore } from '../store/buyerStore'

interface EmptyStateProps {
  isFiltered: boolean
}

export function EmptyState({ isFiltered }: EmptyStateProps) {
  const { setActiveFilter, togglePreferences } = useBuyerStore()

  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
      <div className="w-20 h-20 bg-ocean-900/50 rounded-full flex items-center justify-center mb-6">
        <Anchor size={36} className="text-ocean-600" />
      </div>
      {isFiltered ? (
        <>
          <h3 className="text-white font-bold text-lg mb-2">No active lots in this harbour</h3>
          <p className="text-ocean-500 text-sm mb-6 max-w-xs">
            There are no open lots for this location right now. Check other harbours or wait for new catches to arrive.
          </p>
          <button
            onClick={() => setActiveFilter('all')}
            className="btn-primary"
          >
            Show all harbours
          </button>
        </>
      ) : (
        <>
          <h3 className="text-white font-bold text-lg mb-2">No active lots right now</h3>
          <p className="text-ocean-500 text-sm mb-6 max-w-xs">
            The feed is quiet. Set up your preferred harbours to get notified the moment a new catch is posted.
          </p>
          <button
            onClick={togglePreferences}
            className="btn-primary flex items-center gap-2"
          >
            <Star size={16} />
            Set preferred harbours
          </button>
        </>
      )}
    </div>
  )
}
