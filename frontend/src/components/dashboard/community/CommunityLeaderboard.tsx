import { Crown, Medal, Trophy } from 'lucide-react'
import type { VmsLeaderboardEntry, VmsLeaderboardViewer } from '../../../types/vms'

interface CommunityLeaderboardProps {
  entries: VmsLeaderboardEntry[]
  viewer: VmsLeaderboardViewer | null
}

function getInitials(name: string) {
  const trimmed = name.trim()
  if (!trimmed) {
    return '?'
  }

  const parts = trimmed.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase()
  }

  return trimmed.slice(0, 2).toUpperCase()
}

function formatPoints(points: number) {
  return points.toLocaleString('en-US')
}

export function CommunityLeaderboard({ entries, viewer }: CommunityLeaderboardProps) {
  if (entries.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
        <Trophy className="mx-auto h-10 w-10 text-slate-300" aria-hidden />
        <p className="mt-4 text-sm font-medium text-slate-800">لا يوجد متصدرون بعد</p>
        <p className="mt-1 text-xs text-slate-500">أكمل المهام واجمع النقاط لتظهر في لوحة المتصدرين.</p>
      </div>
    )
  }

  return (
    <div className="leaderboard">
      <ol className="leaderboard-grid" aria-label="الأعضاء المتصدرون">
        {entries.slice(0, 3).map((entry, index) => {
          const Icon = index === 0 ? Crown : Medal
          return (
            <li key={index} className="leaderboard-card" data-first={index === 0} data-viewer={entry.isViewer}>
              <div className="leaderboard-rank"><Icon size={16} aria-hidden="true" /><span>{index + 1}</span></div>
              <span className="leaderboard-avatar" aria-hidden="true">{getInitials(entry.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900" title={entry.name}>{entry.name}</p>
                <p className="mt-1 text-xs text-slate-500"><bdi className="font-bold text-[#146558]">{formatPoints(entry.points)}</bdi> نقطة</p>
              </div>
            </li>
          )
        })}
      </ol>
      {viewer ? (
        <div className="leaderboard-viewer">
          <div className="flex items-center gap-3">
            <span className="leaderboard-viewer-rank"><bdi>{viewer.rank}</bdi></span>
            <div><p className="text-sm font-bold">ترتيبك</p><p className="text-xs text-slate-500">أنت</p></div>
          </div>
          <p className="text-sm"><bdi className="font-bold">{formatPoints(viewer.points)}</bdi> نقطة</p>
        </div>
      ) : null}
    </div>
  )
}

function LeaderboardSkeleton() {
  return (
    <div className="leaderboard-grid mt-4" role="status" aria-label="جار تحميل ترتيب الأعضاء">
      {[0, 1, 2].map((key) => <div key={key} className="h-24 rounded-xl bg-slate-100 motion-safe:animate-pulse" />)}
    </div>
  )
}

CommunityLeaderboard.Skeleton = LeaderboardSkeleton
