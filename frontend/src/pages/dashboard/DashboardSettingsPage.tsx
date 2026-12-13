import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Bell, ShieldCheck, SlidersHorizontal, Award, AlertTriangle, Upload } from 'lucide-react'
import { ChangePasswordCard } from '../../components/dashboard/ChangePasswordCard'
import { DeleteAccountCard } from '../../components/dashboard/DeleteAccountCard'
import { OperationsSecurity } from '../../components/dashboard/OperationsSecurity'
import { PrivacySettings } from '../../components/dashboard/PrivacySettings'
import { NotificationPreferences } from '../../components/dashboard/NotificationPreferences'
import { fetchProfile, updateProfile, uploadProfilePicture, resendEmailVerification, fetchLeaderboard, fetchPointTransactions } from '../../api/vms'
import { getStoredUser } from '../../utils/auth'
import type { MemberProfile } from '../../types/profile'
import type { VmsPointTransaction } from '../../types/vms'
import { formatDateEnCA } from '../../utils/date-format'

const sections = [
  { id: 'account', label: 'الحساب والأمان', icon: ShieldCheck },
  { id: 'notifications', label: 'الإشعارات', icon: Bell },
  { id: 'privacy', label: 'الخصوصية', icon: ShieldCheck },
  { id: 'preferences', label: 'التفضيلات', icon: SlidersHorizontal },
  { id: 'membership', label: 'العضوية والنقاط', icon: Award },
  { id: 'danger', label: 'منطقة الخطر', icon: AlertTriangle },
] as const

type SectionId = typeof sections[number]['id']

function SettingsPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="settings-panel"><h2>{title}</h2>{children}</section>
}

function Unavailable({ children }: { children: ReactNode }) {
  return <p className="settings-note">{children}</p>
}

export function DashboardSettingsPage() {
  const [section, setSection] = useState<SectionId>('account')
  const [user] = useState(getStoredUser)
  const [profile, setProfile] = useState<MemberProfile | null>(null)
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [points, setPoints] = useState<number | null>(null)
  const [transactions, setTransactions] = useState<VmsPointTransaction[]>([])
  const [showTransactions, setShowTransactions] = useState(false)
  const [pointsError, setPointsError] = useState('')

  useEffect(() => {
    let active = true
    if (!user) return
    void fetchProfile(user.membershipNumber)
      .then(({ profile: value }) => {
        if (active) { setProfile(value); setPhone(value.phoneNumber ?? '') }
      })
      .catch(() => { if (active) setLoadError('تعذّر تحميل معلومات الحساب. أعد تحميل الصفحة للمحاولة مجدداً.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [user])

  useEffect(() => {
    if (section !== 'membership' || !user) return
    let active = true
    setPointsError('')
    void Promise.all([fetchLeaderboard(), fetchPointTransactions(user.membershipNumber)])
      .then(([leaderboard, history]) => {
        if (active) { setPoints(leaderboard.viewer?.points ?? null); setTransactions(history.pointTransactions) }
      })
      .catch(() => { if (active) setPointsError('تعذّر تحميل النقاط وسجلّها. انتقل لتبويب آخر ثم ارجع للمحاولة مجدداً.') })
    return () => { active = false }
  }, [section, user])

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try { await action() }
    catch (error) { setMessage(error instanceof Error ? error.message : 'تعذّر حفظ التغيير.') }
    finally { setBusy(false) }
  }

  return (
    <div className="settings-page">
      <header className="mb-5">
        <h1 className="workspace-section-title">الإعدادات</h1>
        <p className="mt-2 text-sm text-slate-500">إدارة الحساب والأمان والإشعارات وتفضيلات المنصّة.</p>
      </header>
      <nav className="settings-tabs" aria-label="أقسام الإعدادات">
        {sections.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={section === id ? 'page' : undefined}
            onClick={() => { setSection(id); setMessage('') }}>
            <Icon size={17} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>
      {message && <p className="settings-feedback" role="status">{message}</p>}

      {section === 'account' && (
        <div className="settings-stack">
          {loading ? <p role="status">جار تحميل الحساب…</p> : loadError ? <p role="alert">{loadError}</p> : profile && (
            <>
              <SettingsPanel title="صورة الحساب">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="settings-avatar">
                    {profile.profilePictureUrl ? <img src={profile.profilePictureUrl} alt="" className="size-full object-cover" /> : (profile.arName || profile.enName || 'عضو').charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1"><p className="font-bold">{profile.arName || profile.enName || 'عضو'}</p><p className="mt-1 text-xs text-slate-500">رقم العضوية <bdi>{profile.membershipNumber}</bdi></p></div>
                  <label className="settings-button cursor-pointer">
                    <Upload size={15} aria-hidden="true" />{busy ? 'جار الرفع…' : 'رفع صورة'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (file) void perform(async () => {
                          const result = await uploadProfilePicture(file)
                          setProfile({ ...profile, profilePictureUrl: result.profilePictureUrl })
                          window.dispatchEvent(new Event('member-profile-updated'))
                          setMessage('تم تحديث الصورة.')
                        })
                      }} />
                  </label>
                  <button type="button" className="settings-button" disabled title="إزالة الصورة تحتاج دعماً من خدمة الحساب">إزالة</button>
                </div>
              </SettingsPanel>
              <SettingsPanel title="معلومات التواصل">
                <div className="settings-row">
                  <div><h3>البريد الإلكتروني</h3><p className="break-all" dir="ltr">{profile.email}</p><small>{profile.emailVerified ? 'البريد مؤكّد' : 'بانتظار تأكيد البريد'}</small></div>
                  {!profile.emailVerified && <button type="button" disabled={busy} className="settings-button" onClick={() => void perform(async () => {
                    const response = await resendEmailVerification(profile.membershipNumber)
                    setMessage(response.message)
                  })}>إرسال رابط التأكيد</button>}
                </div>
                <form className="settings-row" onSubmit={(event) => {
                  event.preventDefault()
                  void perform(async () => {
                    const response = await updateProfile(profile.membershipNumber, { phoneNumber: phone.trim() })
                    setProfile(response.profile)
                    window.dispatchEvent(new Event('member-profile-updated'))
                    setMessage('تم تحديث رقم الهاتف.')
                  })
                }}>
                  <label className="min-w-0 flex-1"><span className="mb-2 block text-sm font-semibold">رقم الهاتف</span>
                    <input className="settings-input" type="tel" dir="ltr" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                  <button disabled={busy} className="settings-button" type="submit">تحديث</button>
                </form>
              </SettingsPanel>
            </>
          )}
          <ChangePasswordCard />
          <SettingsPanel title="الحماية وجلسات الدخول">
            <OperationsSecurity />
          </SettingsPanel>
        </div>
      )}

      {section === 'privacy' && <PrivacySettings/>}
      {section === 'notifications' && (
        <div className="settings-stack">
          <SettingsPanel title="ماذا تريد أن نخبرك به؟">
            <p className="settings-note">إشعارات الطلبات والمهام وفرص التطوع متاحة الآن من مركز الإشعارات، مع حفظ تفضيلات القنوات والتذكيرات.</p>
            <Link className="settings-button" to="/operations/notifications">فتح مركز الإشعارات وتفضيلاته</Link>
            <NotificationPreferences />
          </SettingsPanel>
        </div>
      )}

      {section === 'preferences' && (
        <div className="settings-stack">
          <SettingsPanel title="اللغة والمظهر">
            <Unavailable>التبديل بين اللغات والمظاهر يحتاج تجهيز الواجهة لهذه الخيارات.</Unavailable>
            <label className="settings-row"><span>اللغة</span><select className="settings-input" disabled defaultValue="ar"><option value="ar">العربية</option><option>English</option><option>Türkçe</option></select></label>
            <label className="settings-row"><span>المظهر</span><select className="settings-input" disabled defaultValue="light"><option value="light">فاتح</option><option>داكن</option><option>تلقائي</option></select></label>
          </SettingsPanel>
          <SettingsPanel title="المنطقة الزمنية والتاريخ">
            <p className="settings-note">التواريخ ميلادية، بالترتيب: اليوم ثم الشهر ثم السنة، والساعة بعدها۔ التقويم يبدأ يوم الاثنين۔ الأوقات حسب المنطقة الزمنية لجهازك۔</p>
            <label className="settings-row"><span>المنطقة الزمنية</span><select className="settings-input" disabled defaultValue="device"><option value="device">حسب جهازك</option> <option>إسطنبول</option><option>عمّان</option><option>القاهرة</option><option>UTC</option></select></label>
            <div className="settings-row"><span>تنسيق التاريخ</span><bdi>DD/MM/YYYY HH:mm</bdi></div>
            <div className="settings-row"><span>بداية الأسبوع</span><span>الاثنين</span></div>
          </SettingsPanel>
        </div>
      )}

      {section === 'membership' && (
        <div className="settings-stack">
          <SettingsPanel title="بطاقة العضوية">
            <dl className="space-y-3"><div className="settings-row"><dt>رقم العضوية</dt><dd><bdi>{profile?.membershipNumber ?? user?.membershipNumber}</bdi></dd></div>
              <div className="settings-row"><dt>نوع الحساب</dt><dd>{profile?.role === 'admin' ? 'مدير المنصّة' : 'عضو'}</dd></div></dl>
            <div className="settings-row"><div><h3>ربط حساب تلغرام</h3><p>{profile?.telegramId ? 'حساب تلغرام مرتبط' : 'تفعيل البوت وربطه بعضويتك'}</p></div><Link className="settings-button" to="/telegram-bot">دليل ربط تلغرام</Link></div>
          </SettingsPanel>
          <SettingsPanel title="النقاط">
            {pointsError ? <p role="alert" className="text-sm text-red-700">{pointsError}</p> : <p className="text-sm text-slate-500">رصيد نقاطك الحالي <bdi className="ms-3 text-2xl font-bold text-[#183a33]">{points ?? '—'}</bdi></p>}
            <button className="settings-button mt-4" type="button" aria-expanded={showTransactions} onClick={() => setShowTransactions(!showTransactions)}>{showTransactions ? 'إخفاء سجلّ النقاط' : 'عرض سجلّ النقاط'}</button>
            {showTransactions && !pointsError && (
              transactions.length ? <ul className="mt-4 divide-y divide-slate-100">{transactions.map(transaction => <li key={transaction.id} className="settings-row"><bdi className="text-xs">{formatDateEnCA(transaction.createdAt)}</bdi><bdi className="font-semibold">{transaction.amount > 0 ? '+' : ''}{transaction.amount} نقطة</bdi></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">لا توجد حركات نقاط حالياً.</p>
            )}
          </SettingsPanel>
          <SettingsPanel title="الشارات والإنجازات"><Unavailable>تظهر الشارات عند ربط نظام الإنجازات ببيانات العضوية.</Unavailable><div className="flex flex-wrap gap-2">{['أول تذكرة', 'أول تطوّع', 'خمس فعاليات', 'عضو مميّز'].map(label => <span key={label} className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-500">{label}</span>)}</div></SettingsPanel>
        </div>
      )}

      {section === 'danger' && (
        <SettingsPanel title="منطقة الخطر">
          <div className="settings-row"><div><h3>إلغاء تفعيل الحساب مؤقتاً</h3><p>إيقاف العضوية مع إمكانية استعادتها.</p></div><button type="button" disabled className="settings-button">إلغاء التفعيل</button></div>
          <DeleteAccountCard />
        </SettingsPanel>
      )}
    </div>
  )
}
