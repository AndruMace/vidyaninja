import type { VideoUsageRow } from '@studio/shared-types'
import { aggregateUsage, formatUSD } from '../lib/format'

export function CostBreakdown({ usage }: { usage: VideoUsageRow[] }) {
  const rows = aggregateUsage(usage)

  return (
    <div className="card p-4">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-300">Cost Breakdown</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-slate-400">
            <tr>
              <th className="pb-2 font-medium">Task</th>
              <th className="pb-2 font-medium">Tokens</th>
              <th className="pb-2 font-medium">Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.taskType} className="border-t border-border/70">
                <td className="py-2 text-slate-200">{row.taskType}</td>
                <td className="py-2 text-slate-300">{row.totalTokens.toLocaleString()}</td>
                <td className="py-2 text-slate-200">{formatUSD(row.totalCost)}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td className="py-3 text-slate-400" colSpan={3}>
                  No usage recorded.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}
