import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiGetJson, apiPostJson } from '../../api/client';
import { clearStoredAuth } from '../../utils/auth';

type DeletionInfo = { ownedProjects: { id: string; name: string }[]; mfaRequired: boolean };

export function DeleteAccountCard() {
  const [info, setInfo] = useState<DeletionInfo | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { setInfo(await apiGetJson<DeletionInfo>('/account/deletion')); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذّر التحقق من الحساب.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !info || info.ownedProjects.length) return;
    setBusy(true); setError('');
    try {
      const result = await apiPostJson<{ success: boolean; pending: boolean }, { password: string; confirmation: string; otp?: string }>('/account/delete', {
        password, confirmation: confirmation.trim(), ...(info.mfaRequired ? { otp: otp.trim() } : {}),
      });
      clearStoredAuth();
      window.location.replace(`/login?accountDeletion=${result.pending ? 'pending' : 'done'}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر حذف الحساب.');
      setBusy(false);
      // A concurrent ownership transfer must be checked again on the server.
      void apiGetJson<DeletionInfo>('/account/deletion').then(setInfo).catch(() => {});
    }
  }
  return <div className="settings-stack">
    <div className="settings-row">
      <div><h3>حذف الحساب نهائيًا</h3><p>ستُحذف بيانات حسابك ومشاركاتك وساعاتك نهائيًا، وتُزال ساعاتك من الإحصائيات. تصبح مهامك غير مسندة، وتبقى بيانات الأعضاء الآخرين محفوظة.</p></div>
      <button type="button" className="settings-button text-red-700" disabled={busy || loading || !info} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'إغلاق' : 'حذف الحساب'}</button>
    </div>
    {loading && <p role="status">جارٍ التحقق من ملكية المشاريع…</p>}
    {error && <p className="ops-message error" role="alert">{error}</p>}
    {!loading && !info && <button type="button" className="settings-button" onClick={() => void load()}>إعادة المحاولة</button>}
    {expanded && info && (info.ownedProjects.length ? <div className="settings-note">
      <p className="font-semibold">انقل ملكية هذه المشاريع قبل حذف الحساب:</p>
      <ul className="mt-2 space-y-2">{info.ownedProjects.map(project => <li key={project.id}><Link className="underline" to={`/projects/${project.id}`}>{project.name}</Link></li>)}</ul>
      <p className="mt-2">يمكن نقل الملكية من إعدادات كل مشروع.</p>
      <button type="button" className="settings-button mt-3" onClick={() => void load()} disabled={loading}>التحقق بعد نقل الملكية</button>
    </div> : <form onSubmit={submit} className="ops-editor">
      <p>هذا الإجراء نهائي. أكّد هويتك قبل المتابعة.</p>
      <fieldset disabled={busy} className="grid gap-3 [&_label]:grid [&_label]:gap-1 [&_label]:text-sm [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-emerald-900/20 [&_input]:bg-white [&_input]:px-3 [&_input]:py-2">
        <label>كلمة المرور الحالية<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
        {info.mfaRequired && <label>رمز المصادقة الثنائية أو رمز الاسترداد<input autoComplete="one-time-code" required value={otp} onChange={e => setOtp(e.target.value)} /></label>}
        <label>اكتب «حذف حسابي» للتأكيد<input required autoComplete="off" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="ops-button text-red-700" disabled={busy || confirmation.trim() !== 'حذف حسابي' || !password}>{busy ? 'جارٍ حذف الحساب…' : 'تأكيد حذف حسابي نهائيًا'}</button>
          <button type="button" className="ops-button" onClick={() => { setExpanded(false); setPassword(''); setConfirmation(''); setOtp(''); }}>إلغاء</button>
        </div>
      </fieldset>
    </form>)}
  </div>;
}
