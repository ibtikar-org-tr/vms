import { Suspense, lazy } from 'react'
import { Link } from 'react-router-dom'
import { LazyReveal } from './LazyReveal'

const VolunteersStatsCard = lazy(() =>
  import('./VolunteersStatsCard').then((module) => ({ default: module.VolunteersStatsCard })),
)

function VolunteersCardFallback() {
  return (
    <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white/75 p-3 shadow-lg sm:h-56 sm:p-4">
      <div className="h-3.5 w-20 rounded bg-slate-200/80 sm:h-4 sm:w-24" />
      <div className="mt-3 h-6 w-24 rounded bg-slate-200/70 sm:mt-4 sm:h-8 sm:w-32" />
      <div className="mt-4 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-3">
        <div className="h-11 rounded bg-slate-200/70 sm:h-14" />
        <div className="h-11 rounded bg-slate-200/70 sm:h-14" />
        <div className="h-11 rounded bg-slate-200/70 sm:h-14" />
      </div>
    </div>
  )
}

export function HomeHeroSection() {
  return (
    <div className="grid min-w-0 gap-5">
      <div className="brand-feature rounded-[1.4rem] p-6 sm:p-9">
        <div className="brand-feature-content space-y-5">
          <img src="/logo-ivory.svg" alt="" className="size-12 rounded-xl" />
          <p className="text-sm font-semibold text-[#f0d29a]">
            #جيلٌ_يبتكر
          </p>
          <h1 className="text-3xl font-extrabold leading-tight text-white sm:text-4xl lg:text-5xl">
            منصّة أعضاء تجمّع إبتكار
          </h1>
          <Link
            to="/signup"
            className="inline-flex w-full items-center justify-center rounded-xl bg-[#f0d29a] px-5 py-2.5 text-sm font-bold text-[#183a33] transition-colors hover:bg-[#f9e4bd] sm:w-auto sm:px-6 sm:py-3 sm:text-base"
          >
            نموذج الانتساب لتجمّع إبتكار
          </Link>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/35 bg-white/8 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/18 sm:w-auto sm:px-6 sm:py-3 sm:text-base"
            >
              تسجيل الدخول
            </Link>
            <Link
              to="/iforgot"
              className="inline-flex w-full items-center justify-center rounded-xl px-1 py-2.5 text-sm font-semibold text-[#dfede5] underline-offset-4 hover:text-white hover:underline sm:w-auto sm:py-3 sm:text-base"
            >
              نسيت معلوماتي
            </Link>
            <Link
              to="/telegram-bot"
              className="inline-flex w-full items-center justify-center rounded-xl px-1 py-2.5 text-sm font-semibold text-[#dfede5] underline-offset-4 hover:text-white hover:underline sm:w-auto sm:py-3 sm:text-base"
            >
              تفعيل بوت تيليغرام
            </Link>
          </div>
        </div>
      </div>
      <Suspense fallback={<VolunteersCardFallback />}>
        <LazyReveal delayMs={120}>
          <VolunteersStatsCard />
        </LazyReveal>
      </Suspense>
    </div>
  )
}