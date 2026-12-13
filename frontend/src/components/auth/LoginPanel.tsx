import { type FormEvent, useState } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { login } from '../../api/vms'
import { setStoredSession } from '../../utils/auth'
import { isTelegramActivationRequiredError } from '../../utils/login-errors'

const TELEGRAM_BOT_URL = 'https://t.me/ibtikar_bot'

interface LoginPanelProps {
  onSuccess?: () => void
}

export function LoginPanel({ onSuccess }: LoginPanelProps) {
  const [searchParams] = useSearchParams()
  const registrationRedirect = searchParams.get('redirect')
  const registrationPath = registrationRedirect
    ? `/signup?redirect=${encodeURIComponent(registrationRedirect)}`
    : '/signup'
  const [error, setError] = useState<string | null>(null)
  const [telegramActivationRequired, setTelegramActivationRequired] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setTelegramActivationRequired(false)

    const formData = new FormData(event.currentTarget)
    const identifier = String(formData.get('identifier') ?? '').trim()
    const password = String(formData.get('password') ?? '')

    if (!identifier || !password) {
      setError('يرجى إدخال البريد الإلكتروني أو رقم العضوية وكلمة المرور.')
      return
    }

    setIsSubmitting(true)

    try {
      const otp = String(formData.get('otp') ?? '').trim()
      const payload = await login({ identifier, password, ...(otp ? { otp } : {}) })
      setStoredSession(payload.user, payload.accessToken)
      onSuccess?.()
    } catch (requestError) {
      if (isTelegramActivationRequiredError(requestError)) {
        setTelegramActivationRequired(true)
        setError(null)
        return
      }

      setTelegramActivationRequired(false)
      if (requestError instanceof Error) {
        setError(requestError.message)
      } else {
        setError('تعذر تسجيل الدخول.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="member-login" dir="rtl">
      <section className="login-layout">
        <div className="brand-feature login-brand">
          <div className="brand-feature-content">
            <img className="size-13 rounded-2xl" src="/logo-ivory.svg" alt="" />
            <p className="mt-4 font-bold text-white">تجمّع إبتكار</p>
            <p className="mt-2 text-sm text-[#c6ded4]">بوابة الأعضاء</p>
          </div>
          <p className="brand-feature-content text-sm leading-8 text-[#e5f1eb]">
            لست عضواً في تجمّع إبتكار؟{' '}
            <Link to={registrationPath} className="font-bold text-[#f0d29a] underline underline-offset-4">
              قم بالانتساب للتجمّع الآن
            </Link>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="login-form space-y-5" noValidate>
          <div className="mb-7">
            <h1 className="text-2xl font-extrabold text-[#183a33] sm:text-3xl">تسجيل الدخول إلى حسابك</h1>
            <p className="mt-3 text-sm leading-7 text-[#53645d]">
              استخدم بريدك الإلكتروني وكلمة المرور للوصول إلى لوحة التحكّم.
            </p>
          </div>
          <div>
            <label htmlFor="identifier" className="mb-2 block text-sm font-semibold text-slate-700">
              البريد الإلكتروني أو رقم العضوية
            </label>
            <input
              id="identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              required
              dir="ltr"
              className="login-input px-4"
              placeholder="example@domain.com / 2503017"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-semibold text-slate-700">
              كلمة المرور
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                dir="ltr"
                className="login-input pl-4 pr-12"
                placeholder="********"
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                className="absolute inset-y-0 right-1 flex w-10 items-center justify-center text-slate-500 transition-colors hover:text-slate-800"
                aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              >
                {showPassword ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
              </button>
            </div>
          </div>

          <details className="text-sm text-slate-700">
            <summary className="cursor-pointer">المصادقة الثنائية مفعّلة في حسابي</summary>
            <label htmlFor="otp" className="mt-3 mb-2 block">رمز تطبيق المصادقة أو رمز الاسترداد</label>
            <input id="otp" name="otp" autoComplete="one-time-code" maxLength={30} dir="ltr" className="login-input px-4" />
          </details>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <label className="inline-flex items-center gap-2 text-slate-600">
              <input type="checkbox" name="remember" className="size-4 accent-[#146558]" />
              تذكرني
            </label>
            <Link to="/iforgot" className="font-semibold text-[#146558] underline-offset-4 hover:underline">
              نسيت كلمة المرور؟
            </Link>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="login-submit"
          >
            {isSubmitting ? 'جار تسجيل الدخول...' : 'تسجيل الدخول'}
            <ArrowLeft size={17} aria-hidden="true" />
          </button>

          {telegramActivationRequired ? (
            <div
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
              role="status"
            >
              <p className="font-semibold">تفعيل بوت تيليغرام مطلوب</p>
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-100/60 px-3 py-2 leading-7">
                للعلم: إذا ظهرت لك هذه الرسالة، فهذا يعني أن كلمة المرور التي أدخلتها صحيحة.
              </p>
              <p className="mt-2 leading-7">
                يجب تفعيل بوت تيليغرام قبل تسجيل الدخول. افتح البوت وأرسل{' '}
                <span className="font-mono font-semibold" dir="ltr">
                  /verify
                </span>{' '}
                ثم أكمل التحقق.
              </p>
              <p className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <a
                  href={TELEGRAM_BOT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-amber-900 underline-offset-4 hover:underline"
                >
                  فتح البوت على تيليغرام
                </a>
                <Link
                  to="/telegram-bot"
                  className="font-semibold text-amber-900 underline-offset-4 hover:underline"
                >
                  دليل التفعيل خطوة بخطوة
                </Link>
              </p>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
          ) : null}

          <p className="text-center text-sm text-slate-600">
            <Link to="/" className="font-semibold text-slate-800 underline-offset-4 hover:underline">
              العودة إلى الصفحة الرئيسية
            </Link>
          </p>
        </form>
      </section>
    </main>
  )
}
