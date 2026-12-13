import { ArrowUpLeft, CalendarDays, ChartNoAxesColumn, ClipboardList, FolderKanban, Globe2, Send, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { paths } from '../../routes/paths'
import { useEffect, useMemo, useState } from 'react'
import { fetchEvents, fetchProjects, fetchTasks } from '../../api/vms'
import { useHomeStats } from '../../hooks/useHomeStats'
import { getStoredUser } from '../../utils/auth'
import { OperationsOverview } from '../../components/dashboard/OperationsOverview'

export function DashboardMainPage() {
  const { stats, isLoading: isStatsLoading } = useHomeStats()
  const [projectsCount, setProjectsCount] = useState(0)
  const [eventsCount, setEventsCount] = useState(0)
  const [openTasksCount, setOpenTasksCount] = useState(0)
  const [countsState, setCountsState] = useState<'loading' | 'ready' | 'error'>('loading')
  const user = useMemo(() => getStoredUser(), [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadDashboardCounts() {
      try {
        const [projectsPayload, eventsPayload, tasksPayload] = await Promise.all([
          fetchProjects(user?.membershipNumber),
          fetchEvents(),
          fetchTasks(user?.membershipNumber ?? ''),
        ])

        if (controller.signal.aborted) {
          return
        }

        setCountsState('ready')
        setProjectsCount(projectsPayload.projects.length)
        setEventsCount(eventsPayload.events.length)
        setOpenTasksCount(tasksPayload.tasks.filter((task) => task.status === 'open' || task.status === 'in_progress').length)
      } catch {
        if (!controller.signal.aborted) setCountsState('error')
      }
    }

    loadDashboardCounts()

    return () => {
      controller.abort()
    }
  }, [user?.membershipNumber])

  const formatCount = (value: number | undefined) => value?.toLocaleString('en-US') ?? '—'
  const countsAvailable = countsState === 'ready'
  const summaryCards = [
    { label: 'إجمالي الأعضاء', value: stats?.overview.totalMembers, icon: Users },
    { label: 'نشطون على التلغرام', value: stats?.overview.telegramActive, icon: Send },
    { label: 'المشاريع', value: countsAvailable ? projectsCount : undefined, icon: FolderKanban, to: paths.projects },
    { label: 'المهام المفتوحة', value: countsAvailable ? openTasksCount : undefined, icon: ClipboardList, to: paths.agenda },
  ]
  const genderRows = [
    { label: 'الذكور', value: stats?.genderDistribution.malePercentage, color: 'bg-[#146558]' },
    { label: 'الإناث', value: stats?.genderDistribution.femalePercentage, color: 'bg-[#ab742d]' },
  ]
  const ageGroups = stats?.ageDistribution ?? []
  const maxAgeCount = Math.max(1, ...ageGroups.map(({ count }) => count))
  const isLoading = isStatsLoading || countsState === 'loading'
  const hasMissingData = !stats || countsState === 'error'

  return (
    <div className="overview">
      <OperationsOverview />
      <header className="brand-feature overview-intro">
        <div className="brand-feature-content">
          <div className="overview-status" role="status">
            <span data-state={isLoading ? 'loading' : hasMissingData ? 'error' : 'ready'} />
            {isLoading ? 'جار تحديث الإحصائيات…' : hasMissingData ? 'بعض البيانات غير متاحة' : 'آخر تحديث مكتمل'}
          </div>
          <h1>لوحة الإحصائيات</h1>
          <p>تابع نشاط الأعضاء والمشاريع والمهام في مكان واحد.</p>
        </div>
      </header>

      <section className="overview-metrics" aria-label="مؤشرات المنصّة" aria-busy={isLoading}>
        {summaryCards.map(({ label, value, icon: Icon, to }) => {
          const contents = (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="overview-icon"><Icon size={20} aria-hidden="true" /></span>
                {to && <ArrowUpLeft size={17} className="text-[#4a7068]" aria-hidden="true" />}
              </div>
              <p className="overview-metric-number"><bdi>{formatCount(value)}</bdi></p>
              <p className="overview-metric-label">{label}</p>
            </>
          )
          return to
            ? <Link key={label} to={to} className="overview-metric overview-metric-link">{contents}</Link>
            : <article key={label} className="overview-metric">{contents}</article>
        })}
      </section>

      <div className="overview-insights">
        <section className="overview-panel">
          <h2>ملخص التوزيع</h2>
          <div className="mt-5 space-y-4">
            {genderRows.map(({ label, value, color }) => (
              <div key={label}>
                <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                  <span>{label}</span>
                  <bdi className="font-bold">{value === undefined ? '—' : value + '%'}</bdi>
                </div>
                <div className="overview-track" aria-hidden="true">
                  <div className={color} style={{ width: Math.min(100, Math.max(0, value ?? 0)) + '%' }} />
                </div>
              </div>
            ))}
          </div>
          <dl className="overview-facts">
            <div><dt><Globe2 size={17} aria-hidden="true" /> الدول</dt><dd><bdi>{formatCount(stats?.overview.countriesCount)}</bdi></dd></div>
            <div><dt><CalendarDays size={17} aria-hidden="true" /> الفعاليات</dt><dd><bdi>{formatCount(countsAvailable ? eventsCount : undefined)}</bdi></dd></div>
          </dl>
        </section>

        <section className="overview-panel">
          <h2>توزيع الأعمار</h2>
          {ageGroups.length > 0 ? (
            <div className="mt-5 space-y-4">
              {ageGroups.map(({ group, count }) => (
                <div key={group}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-sm"><bdi>{group}</bdi><bdi className="font-bold">{formatCount(count)}</bdi></div>
                  <div className="overview-track" aria-hidden="true">
                    <div className="bg-[#146558]" style={{ width: Math.max(0, count) / maxAgeCount * 100 + '%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overview-empty">
              <span className="overview-icon"><ChartNoAxesColumn size={22} aria-hidden="true" /></span>
              <p>{isStatsLoading ? 'جار تحميل توزيع الأعمار…' : stats ? 'لا توجد بيانات توزيع أعمار حالياً.' : 'تعذّر تحميل توزيع الأعمار.'}</p>
            </div>
          )}
        </section>
      </div>

    </div>
  )
}
