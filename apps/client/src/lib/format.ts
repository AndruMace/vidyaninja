import type { VideoUsageRow } from '@studio/shared-types'

const CURRENCY = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 4,
})

export function formatUSD(value: number): string {
  return CURRENCY.format(value)
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleString()
}

export function aggregateUsage(usage: VideoUsageRow[]): Array<{ taskType: string; totalCost: number; totalTokens: number }> {
  const map = new Map<string, { totalCost: number; totalTokens: number }>()

  usage.forEach((row) => {
    const current = map.get(row.taskType) ?? { totalCost: 0, totalTokens: 0 }
    current.totalCost += row.costUSD
    current.totalTokens += row.totalTokens
    map.set(row.taskType, current)
  })

  return Array.from(map.entries()).map(([taskType, values]) => ({
    taskType,
    totalCost: Number(values.totalCost.toFixed(6)),
    totalTokens: values.totalTokens,
  }))
}
