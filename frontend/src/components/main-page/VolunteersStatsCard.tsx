import { useHomeStats } from '../../hooks/useHomeStats'

export function VolunteersStatsCard() {
  const { stats, isLoading } = useHomeStats()
  const values = stats?.volunteering
  const number = (value: number | undefined) => value === undefined ? '—' : value.toLocaleString('en-GB', { maximumFractionDigits: 1 })
  return <section className="rounded-2xl border border-[#d8e4de] bg-white p-4 sm:p-5" aria-label="أثر التطوع" aria-busy={isLoading}>
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="text-sm font-semibold text-[#526c63]">متطوعون بإنجازات معتمدة</h2><p className="mt-2 text-3xl font-bold text-[#183e35]">{number(values?.volunteers)}</p></div>
      <span className="rounded-lg bg-[#edf5ee] px-3 py-2 text-xs text-[#315c4e]">أثرنا معاً</span>
    </div>
    <div className="mt-5 grid grid-cols-3 gap-3 text-xs">
      {([['المشاركون',values?.participants],['فعاليات عامة',values?.events],['ساعات معتمدة',values?.hours]] as const).map(([label,value]) => <div key={label} className="rounded-lg bg-[#f4f7f2] p-3"><p className="text-[#526c63]">{label}</p><p className="mt-2 text-lg font-semibold text-[#183e35]">{number(value)}</p></div>)}
    </div>
    <p className="mt-3 text-xs text-[#526c63]">{isLoading ? 'جارٍ تحديث الأرقام…' : values ? 'تستند الساعات إلى التطوع والمهام المعتمدة.' : 'تعذّر تحميل الإحصائيات حالياً.'}</p>
  </section>
}
