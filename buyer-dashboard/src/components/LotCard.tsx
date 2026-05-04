import { useState, useEffect } from 'react'
import {
  Clock,
  MapPin,
  Scale,
  TrendingUp,
  Zap,
  ChevronDown,
  ChevronUp,
  Star,
  Cpu,
  ShoppingCart,
  Flame,
} from 'lucide-react'
import type { Lot } from '../types'
import { useBuyerStore } from '../store/buyerStore'
import {
  formatPrice,
  formatWeight,
  formatLandingTime,
  formatPostedTime,
  getGradeColor,
  getStatusConfig,
  getLandingUrgency,
} from '../utils/format'
import { differenceInMinutes } from 'date-fns'

const BID_INCREMENTS = [
  { label: '+$0.10', value: 0.10 },
  { label: '+$0.50', value: 0.50 },
  { label: '+$1.00', value: 1.00 },
]

interface LotCardProps {
  lot: Lot
}

export function LotCard({ lot }: LotCardProps) {
  const { placeBid, buyNow, profile } = useBuyerStore()
  const [showDetails, setShowDetails] = useState(false)
  const [bidFlash, setBidFlash] = useState(false)
  const [prevPrice, setPrevPrice] = useState(lot.currentPricePerlb)
  const [priceDirection, setPriceDirection] = useState<'up' | 'down' | null>(null)

  const isSold = lot.status === 'sold'
  const statusConfig = getStatusConfig(lot.status)
  const urgency = getLandingUrgency(lot.estimatedLandingTime)
  const isPreferred = profile.preferences.preferredHarbours.includes(lot.harbour)
  const minsToLanding = differenceInMinutes(lot.estimatedLandingTime, new Date())
  const myBid = profile.activeBids[lot.id]

  useEffect(() => {
    if (lot.currentPricePerlb !== prevPrice) {
      setPriceDirection(lot.currentPricePerlb > prevPrice ? 'up' : 'down')
      setBidFlash(true)
      const t = setTimeout(() => {
        setBidFlash(false)
        setPriceDirection(null)
      }, 1500)
      setPrevPrice(lot.currentPricePerlb)
      return () => clearTimeout(t)
    }
  }, [lot.currentPricePerlb, prevPrice])

  const handleBid = (increment: number) => {
    if (isSold) return
    placeBid(lot.id, increment)
    setBidFlash(true)
    setTimeout(() => setBidFlash(false), 600)
  }

  const handleBuyNow = () => {
    if (isSold) return
    buyNow(lot.id)
  }

  return (
    <div
      className={`lot-card animate-fade-in ${lot.isNew ? 'ring-1 ring-ocean-400/40' : ''}
        ${isSold ? 'opacity-60' : ''}`}
    >
      {/* Photo Section */}
      <div className="relative h-44 overflow-hidden">
        <img
          src={lot.photoUrl}
          alt={lot.photoAlt}
          className={`w-full h-full object-cover transition-transform duration-700 
            ${isSold ? 'grayscale' : 'hover:scale-105'}`}
          loading="lazy"
        />
        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-ocean-950/90 via-ocean-950/20 to-transparent" />

        {/* Top badges */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <span className={`status-badge ${statusConfig.color}`}>
            {statusConfig.pulse && !isSold && (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping-slow absolute inline-flex h-full w-full rounded-full bg-current opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-current" />
              </span>
            )}
            {statusConfig.label}
          </span>
          {lot.isNew && !isSold && (
            <span className="status-badge bg-coral-500/90 text-white animate-bounce-gentle">
              <Flame size={10} />
              NEW
            </span>
          )}
        </div>

        {/* Preferred harbour star */}
        {isPreferred && (
          <div className="absolute top-3 right-3">
            <Star size={18} className="text-amber-400 fill-amber-400 drop-shadow-lg" />
          </div>
        )}

        {/* Bottom info bar */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
          <div>
            <p className="text-white font-bold text-lg leading-tight drop-shadow-lg">
              {lot.boatName}
            </p>
            <p className="text-ocean-200 text-xs">{lot.captainName}</p>
          </div>
          {isSold && (
            <span className="bg-gray-800/80 text-gray-300 text-xs font-bold px-2 py-1 rounded-lg">
              SOLD
            </span>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 space-y-3">
        {/* Location + Time Row */}
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-1.5 text-ocean-300">
            <MapPin size={13} />
            <span className="font-medium">{lot.harbour}</span>
          </div>
          <div
            className={`flex items-center gap-1.5 font-semibold text-sm
              ${urgency === 'imminent' ? 'text-coral-400 animate-pulse' : urgency === 'soon' ? 'text-amber-400' : 'text-ocean-300'}`}
          >
            <Clock size={13} />
            <span>
              {minsToLanding < 0 ? 'Arrived' : formatLandingTime(lot.estimatedLandingTime)}
            </span>
          </div>
        </div>

        {/* AI Grading */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`grade-badge ${getGradeColor(lot.grading.grade)}`}>
            <Cpu size={11} />
            Grade {lot.grading.grade}
          </span>
          <span className="text-xs text-ocean-400">
            {lot.grading.confidence}% confidence
          </span>
          <div className="flex gap-2 ml-auto text-xs text-ocean-400">
            <span className="flex items-center gap-1">
              <Scale size={11} />
              {formatWeight(lot.weightLbs)}
            </span>
          </div>
        </div>

        {/* Grading quick stats */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-ocean-900/50 rounded-lg p-2">
            <p className="text-seafoam-400 font-bold text-sm">{lot.grading.hardShellRatio}%</p>
            <p className="text-ocean-400 text-xs">Hard Shell</p>
          </div>
          <div className="bg-ocean-900/50 rounded-lg p-2">
            <p className="text-ocean-300 font-bold text-sm">
              {lot.grading.averageWeightLbs} lb
            </p>
            <p className="text-ocean-400 text-xs">Avg Weight</p>
          </div>
          <div className="bg-ocean-900/50 rounded-lg p-2">
            <p className="text-amber-400 font-bold text-sm">{lot.grading.culls}</p>
            <p className="text-ocean-400 text-xs">Culls</p>
          </div>
        </div>

        {/* Price + Bid Count */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`text-2xl font-black transition-colors duration-500
                  ${bidFlash
                    ? priceDirection === 'up'
                      ? 'text-seafoam-400'
                      : priceDirection === 'down'
                        ? 'text-coral-400'
                        : 'text-white'
                    : 'text-white'
                  }`}
              >
                {formatPrice(lot.currentPricePerlb)}
              </span>
              <span className="text-ocean-400 text-sm">/lb</span>
              {priceDirection && (
                <TrendingUp
                  size={14}
                  className={`${priceDirection === 'up' ? 'text-seafoam-400' : 'text-coral-400 rotate-180'} animate-bounce-gentle`}
                />
              )}
            </div>
            <p className="text-ocean-400 text-xs">
              {lot.bidCount} bid{lot.bidCount !== 1 ? 's' : ''}
              {myBid ? ` · My bid: ${formatPrice(myBid)}/lb` : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-ocean-500">Buy Now</p>
            <p className="text-amber-400 font-bold">{formatPrice(lot.buyNowPricePerlb)}/lb</p>
          </div>
        </div>

        {/* Quick Bid Buttons */}
        {!isSold && (
          <div className="space-y-2">
            <div className="flex gap-2">
              {BID_INCREMENTS.map(({ label, value }) => (
                <button
                  key={value}
                  onClick={() => handleBid(value)}
                  className="btn-bid flex-1"
                >
                  <span className="flex items-center justify-center gap-1">
                    <TrendingUp size={12} />
                    {label}
                  </span>
                </button>
              ))}
            </div>

            <button
              onClick={handleBuyNow}
              className="btn-buy-now w-full flex items-center justify-center gap-2"
            >
              <ShoppingCart size={15} />
              Buy Now @ {formatPrice(lot.buyNowPricePerlb)}/lb
              <span className="text-amber-200 text-xs">
                ({formatPrice(lot.buyNowPricePerlb * lot.weightLbs)} total)
              </span>
            </button>
          </div>
        )}

        {isSold && (
          <div className="text-center py-2 text-gray-500 text-sm font-semibold">
            This lot has been sold
          </div>
        )}

        {/* Expandable Details */}
        <button
          onClick={() => setShowDetails(!showDetails)}
          className="flex items-center gap-1 text-xs text-ocean-500 hover:text-ocean-300 
                     transition-colors w-full justify-center pt-1"
        >
          {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {showDetails ? 'Hide' : 'Show'} full grading details
        </button>

        {showDetails && (
          <div className="animate-slide-in space-y-3 border-t border-ocean-800/50 pt-3">
            <div className="flex items-center gap-2">
              <Cpu size={14} className="text-ocean-400" />
              <span className="text-ocean-300 text-xs font-semibold uppercase tracking-wider">
                AI Grading Report
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-ocean-500">Total Count</span>
                  <span className="text-white font-medium">{lot.grading.totalCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ocean-500">Hard Shell</span>
                  <span className="text-seafoam-400 font-medium">{lot.grading.hardShellRatio}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ocean-500">Soft Shell</span>
                  <span className="text-amber-400 font-medium">{lot.grading.softShellRatio}%</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-ocean-500">Berried</span>
                  <span className="text-white font-medium">{lot.grading.berried}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ocean-500">Culls</span>
                  <span className="text-coral-400 font-medium">{lot.grading.culls}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ocean-500">Catch Zone</span>
                  <span className="text-white font-medium">{lot.catchArea.split('–')[0].trim()}</span>
                </div>
              </div>
            </div>

            {lot.grading.notes.length > 0 && (
              <div className="bg-ocean-900/50 rounded-lg p-2.5">
                <p className="text-ocean-500 text-xs mb-1.5 font-semibold">Notes</p>
                <div className="flex flex-wrap gap-1">
                  {lot.grading.notes.map((note) => (
                    <span
                      key={note}
                      className="text-xs bg-ocean-800/60 text-ocean-300 px-2 py-0.5 rounded-full"
                    >
                      {note}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 text-xs text-ocean-500">
              <Zap size={11} className="text-amber-400" />
              <span>Posted {formatPostedTime(lot.postedAt)} · {lot.catchArea}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
