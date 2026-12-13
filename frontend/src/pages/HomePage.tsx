import { Suspense, lazy, useMemo } from 'react'
import { HomeHeroSection } from '../components/main-page/HomeHeroSection'
import { LazyReveal } from '../components/main-page/LazyReveal'
import { Seo } from '../components/Seo'
import { useHomeStats } from '../hooks/useHomeStats'
import { DEFAULT_DESCRIPTION, SITE_NAME } from '../seo/config'
import { buildHomePageJsonLd } from '../seo/json-ld'

const MembersOverviewCard = lazy(() =>
  import('../components/main-page/MembersOverviewCard').then((module) => ({ default: module.MembersOverviewCard })),
)
const GenderDistributionCard = lazy(() =>
  import('../components/main-page/GenderDistributionCard').then((module) => ({ default: module.GenderDistributionCard })),
)
const AgeAnalyticsCard = lazy(() =>
  import('../components/main-page/AgeAnalyticsCard').then((module) => ({ default: module.AgeAnalyticsCard })),
)
const YourMessagesFloating = lazy(() =>
  import('../components/main-page/YourMessagesFloating').then((module) => ({ default: module.YourMessagesFloating })),
)

function StatsCardFallback() {
  return (
    <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white/75 p-4 shadow-lg">
      <div className="h-4 w-28 rounded bg-slate-200/80" />
      <div className="mt-4 h-8 w-40 rounded bg-slate-200/70" />
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="h-12 rounded bg-slate-200/70" />
        <div className="h-12 rounded bg-slate-200/70" />
      </div>
    </div>
  )
}

export function HomePage() {
  const { stats } = useHomeStats()
  const homeJsonLd = useMemo(() => buildHomePageJsonLd(), [])

  return (
    <>
      <Seo
        title={SITE_NAME}
        description={DEFAULT_DESCRIPTION}
        keywords="إبتكار, تجمّع إبتكار, منصة الأعضاء, تطوع, فعاليات, مشاريع, شباب, إحصاءات الأعضاء"
        pathname="/"
        jsonLd={homeJsonLd}
      />
      <main className="member-welcome min-h-dvh px-4 py-6 sm:px-8 sm:py-10" dir="rtl">
        <div className="relative mx-auto w-full max-w-6xl">
          <Suspense fallback={null}>
            <YourMessagesFloating />
          </Suspense>
          <section className="grid items-start gap-5 md:grid-cols-[1.1fr_1fr] md:gap-7">
          <HomeHeroSection />

          <div className="grid gap-4">
            <Suspense fallback={<StatsCardFallback />}>
              <LazyReveal delayMs={0}>
                <MembersOverviewCard overview={stats?.overview} />
              </LazyReveal>
            </Suspense>
            <Suspense fallback={<StatsCardFallback />}>
              <LazyReveal delayMs={90}>
                <GenderDistributionCard genderDistribution={stats?.genderDistribution} />
              </LazyReveal>
            </Suspense>
            <Suspense fallback={<StatsCardFallback />}>
              <LazyReveal delayMs={170}>
                <AgeAnalyticsCard ageDistribution={stats?.ageDistribution} />
              </LazyReveal>
            </Suspense>
          </div>
          </section>
        </div>
      </main>
    </>
  )
}
