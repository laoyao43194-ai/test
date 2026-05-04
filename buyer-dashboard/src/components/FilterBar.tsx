import { SlidersHorizontal, Star, Clock, TrendingUp, Sparkles } from 'lucide-react'
import { useBuyerStore } from '../store/buyerStore'
import { HARBOURS } from '../data/mockData'
import type { Harbour } from '../types'

const SORT_OPTIONS = [
  { value: 'time' as const, label: 'Landing Time', icon: <Clock size={13} /> },
  { value: 'price' as const, label: 'Price', icon: <TrendingUp size={13} /> },
  { value: 'grade' as const, label: 'Grade', icon: <Star size={13} /> },
  { value: 'new' as const, label: 'Newest', icon: <Sparkles size={13} /> },
]

export function FilterBar() {
  const { activeFilter, sortBy, setActiveFilter, setSortBy, profile, lots } = useBuyerStore()

  const activeLotCount = lots.filter((l) => l.status !== 'sold').length
  const preferredHarbours = profile.preferences.preferredHarbours

  return (
    <div className="bg-ocean-950/60 backdrop-blur-sm border-b border-ocean-800/30 sticky top-14 z-30">
      <div className="max-w-2xl mx-auto px-4 py-3 space-y-3">
        {/* Stats bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-white font-bold text-sm">{activeLotCount} Active Lots</span>
            <span className="text-ocean-500 text-xs">·</span>
            <span className="text-ocean-400 text-xs">{lots.filter((l) => l.isNew).length} new since last visit</span>
          </div>
          <div className="flex items-center gap-1.5 text-ocean-400 text-xs">
            <SlidersHorizontal size={13} />
            <span>Sort:</span>
            <div className="flex gap-1">
              {SORT_OPTIONS.map(({ value, label, icon }) => (
                <button
                  key={value}
                  onClick={() => setSortBy(value)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-all
                    ${sortBy === value
                      ? 'bg-ocean-600/60 text-white border border-ocean-500/50'
                      : 'text-ocean-500 hover:text-ocean-300'}`}
                >
                  {icon}
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Harbour filter pills */}
        <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          <button
            onClick={() => setActiveFilter('all')}
            className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-all
              ${activeFilter === 'all'
                ? 'bg-ocean-500 text-white shadow-lg shadow-ocean-500/20'
                : 'bg-ocean-900/50 text-ocean-400 hover:text-white border border-ocean-800/50'}`}
          >
            All Harbours
          </button>

          {/* Preferred harbours first */}
          {preferredHarbours.map((harbour) => (
            <button
              key={harbour}
              onClick={() => setActiveFilter(harbour as Harbour)}
              className={`flex-shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-all
                ${activeFilter === harbour
                  ? 'bg-amber-500/80 text-white shadow-lg shadow-amber-500/20'
                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/30 hover:bg-amber-500/20'}`}
            >
              <Star size={10} className="fill-current" />
              {harbour}
            </button>
          ))}

          {/* Other harbours */}
          {HARBOURS.filter((h) => !preferredHarbours.includes(h)).map((harbour) => {
            const count = lots.filter((l) => l.harbour === harbour && l.status !== 'sold').length
            if (count === 0) return null
            return (
              <button
                key={harbour}
                onClick={() => setActiveFilter(harbour as Harbour)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition-all
                  ${activeFilter === harbour
                    ? 'bg-ocean-500 text-white shadow-lg shadow-ocean-500/20'
                    : 'bg-ocean-900/50 text-ocean-400 hover:text-white border border-ocean-800/50'}`}
              >
                {harbour}
                {count > 0 && (
                  <span className="ml-1.5 bg-ocean-700/60 px-1.5 py-0.5 rounded-full text-[10px]">
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
