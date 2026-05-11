import { formatDistanceToNow, format, differenceInMinutes } from 'date-fns'
import type { LobsterGrade, LotStatus } from '../types'

export function formatPrice(price: number): string {
  return `$${price.toFixed(2)}`
}

export function formatWeight(lbs: number): string {
  return `${lbs.toLocaleString()} lbs`
}

export function formatLandingTime(date: Date): string {
  const mins = differenceInMinutes(date, new Date())
  if (mins < 0) return 'At wharf now'
  if (mins < 60) return `~${mins} min`
  return format(date, 'h:mm a')
}

export function formatPostedTime(date: Date): string {
  return formatDistanceToNow(date, { addSuffix: true })
}

export function getGradeColor(grade: LobsterGrade): string {
  const colors: Record<LobsterGrade, string> = {
    'A+': 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
    'A': 'bg-ocean-500/20 text-ocean-300 border border-ocean-500/30',
    'B+': 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    'B': 'bg-orange-500/20 text-orange-300 border border-orange-500/30',
    'C': 'bg-red-500/20 text-red-300 border border-red-500/30',
  }
  return colors[grade]
}

export function getStatusConfig(status: LotStatus): {
  label: string
  color: string
  pulse: boolean
} {
  const configs: Record<LotStatus, { label: string; color: string; pulse: boolean }> = {
    landing_soon: {
      label: 'Landing Soon',
      color: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
      pulse: true,
    },
    at_wharf: {
      label: 'At Wharf',
      color: 'bg-seafoam-500/20 text-seafoam-300 border border-seafoam-500/40',
      pulse: true,
    },
    bidding_open: {
      label: 'Bidding Open',
      color: 'bg-ocean-500/20 text-ocean-300 border border-ocean-500/40',
      pulse: true,
    },
    sold: {
      label: 'Sold',
      color: 'bg-gray-500/20 text-gray-400 border border-gray-500/40',
      pulse: false,
    },
    reserved: {
      label: 'Reserved',
      color: 'bg-purple-500/20 text-purple-300 border border-purple-500/40',
      pulse: false,
    },
  }
  return configs[status]
}

export function getLandingUrgency(date: Date): 'imminent' | 'soon' | 'later' {
  const mins = differenceInMinutes(date, new Date())
  if (mins <= 10) return 'imminent'
  if (mins <= 30) return 'soon'
  return 'later'
}
