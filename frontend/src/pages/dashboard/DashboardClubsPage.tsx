import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchClubsDashboard } from '../../api/vms'
import type { VmsClubDashboard } from '../../types/vms'
import { getStoredUser } from '../../utils/auth'

const VISIBILITY_LABEL: Record<string, string> = {
  public: 'عام',
  private: 'خاص',
  draft: 'مسودة',
}

const JOIN_POLICY_LABEL: Record<string, string> = {
  auto_approve: 'دخول مباشر',
  request_to_join: 'طلب انضمام',
  invite_only: 'بدعوة فقط',
}

export function DashboardClubsPage() {
  const user = useMemo(() => getStoredUser(), [])
  const [clubs, setClubs] = useState<VmsClubDashboard[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)

  const publicClubs = useMemo(
    () => clubs.filter((club) => club.visibility === 'public'),
    [clubs],
  )

  const joinedPublicClubs = useMemo(
    () => publicClubs.filter((club) => club.isJoined),
    [publicClubs],
  )

  const otherPublicClubs = useMemo(
    () => publicClubs.filter((club) => !club.isJoined),
    [publicClubs],
  )

  useEffect(() => {
    const controller = new AbortController()

    async function loadClubs() {
      try {
        const clubsPayload = await fetchClubsDashboard(user?.membershipNumber)

        if (!controller.signal.aborted) {
          setClubs(clubsPayload.clubs)
          setHasError(false)
        }
      } catch {
        if (!controller.signal.aborted) {
          setHasError(true)
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    void loadClubs()

    return () => {
      controller.abort()
    }
  }, [user?.membershipNumber])

  const renderClubCard = (club: VmsClubDashboard) => {
    const description = club.description?.trim()

    return (
      <li key={club.id}>
        <article className="catalog-club-card">
          {club.imageUrl ? (
            <div className="mb-3 h-28 overflow-hidden rounded-lg bg-slate-100">
              <img src={club.imageUrl} alt={club.name} className="h-full w-full object-cover" loading="lazy" />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{club.name}</h3>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700">
              {VISIBILITY_LABEL[club.visibility] ?? club.visibility}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {club.country ? (
              <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[11px] font-medium text-cyan-700">
                {club.country}
              </span>
            ) : null}
            {club.region ? (
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                {club.region}
              </span>
            ) : null}
            {club.address === 'online' ? (
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                أون لاين
              </span>
            ) : null}
          </div>

          <p className="mt-2 text-xs text-slate-500">{JOIN_POLICY_LABEL[club.joinPolicy] ?? club.joinPolicy}</p>

          {description ? <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">{description}</p> : null}

          <div className="mt-3 flex flex-col gap-1 text-[11px] text-slate-500">
            <span>المشروع: {club.projectName ?? club.projectId}</span>
            <span>عدد الأعضاء: {club.membersCount}</span>
          </div>

          <div className="mt-3 text-left">
            <Link
              to={`/clubs/${club.id}`}
              className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100"
            >
              التفاصيل
            </Link>
          </div>
        </article>
      </li>
    )
  }

  return (
    <section className="catalog-page">
      <div className="workspace-section-heading flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="workspace-section-title">الأندية</h1>
          <p className="mt-1 text-sm text-slate-500">الأندية العامة المنشورة ضمن المشاريع.</p>
          <p className="mt-1 text-xs text-slate-500">إضافة الأندية وإدارتها تتم من صفحة المشروع بواسطة مالك المشروع أو مديريه.</p>
        </div>
        <span className="inline-flex w-fit rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
          {publicClubs.length} نادي عام
        </span>
      </div>

      {isLoading ? <p className="mt-6 text-center text-sm text-slate-500">جار تحميل الأندية...</p> : null}
      {hasError ? <p className="mt-6 text-center text-sm text-red-600">تعذر تحميل الأندية.</p> : null}

      {!isLoading && !hasError ? (
        publicClubs.length === 0 ? (
          <p className="mt-6 text-center text-sm text-slate-500">لا توجد أندية عامة حالياً.</p>
        ) : (
          <div className="mt-4 space-y-5">
            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 sm:text-base">الأندية التي انضممت إليها</h3>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  {joinedPublicClubs.length} نادي
                </span>
              </div>

              {joinedPublicClubs.length === 0 ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  لم تنضم إلى أي نادٍ عام بعد.
                </p>
              ) : (
                <ul className="catalog-grid">{joinedPublicClubs.map(renderClubCard)}</ul>
              )}
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 sm:text-base">باقي الأندية العامة</h3>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                  {otherPublicClubs.length} نادي
                </span>
              </div>

              {otherPublicClubs.length === 0 ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  لا توجد أندية عامة إضافية.
                </p>
              ) : (
                <ul className="catalog-grid">{otherPublicClubs.map(renderClubCard)}</ul>
              )}
            </section>
          </div>
        )
      ) : null}
    </section>
  )
}
