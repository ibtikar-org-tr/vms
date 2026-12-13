import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { WifiOff, ArrowRight, RefreshCw, X } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Dialog } from '@capacitor/dialog';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { useKeyboardViewport } from './useKeyboardViewport';
import { getStoredUser } from '../../frontend/src/utils/auth';
import { useLaunchScreen } from './useLaunchScreen';
import { API_BASE } from '../../frontend/src/api/client';
import './mobile.css';
import { NativeNotifications } from './NativeNotifications';

const native = Capacitor.isNativePlatform();
const localDemo = import.meta.env.VITE_MOBILE_LOCAL;
const wifiDemo = import.meta.env.VITE_MOBILE_WIFI;
const temporaryDemo = import.meta.env.VITE_MOBILE_TEMPORARY;

async function mayLeave() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  if (!event.defaultPrevented) return true;
  if (!native) return window.confirm('لديك تغييرات غير محفوظة. هل تريد مغادرة الصفحة؟');
  return (await Dialog.confirm({ title: 'تغييرات غير محفوظة', message: 'هل تريد المغادرة دون حفظ التغييرات؟', okButtonTitle: 'مغادرة', cancelButtonTitle: 'البقاء' })).value;
}

async function shareDownload(href: string, filename: string) {
  const blob = await (await fetch(href)).blob();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  const safeName = filename.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(0, 120) || 'ibtikar-file';
  const { uri } = await Filesystem.writeFile({ directory: Directory.Cache, path: `exports/${Date.now()}-${safeName}`, data: base64, recursive: true });
  try { await Share.share({ title: filename, files: [uri] }); }
  catch (error) { if (!(error instanceof Error) || !/cancel/i.test(error.message)) throw error; }
}

export function MobileShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [connected, setConnected] = useState(true);
  const [service, setService] = useState<'checking' | 'ready' | 'down'>('checking');
  const [message, setMessage] = useState('');
  useKeyboardViewport();
  const checkingService = useRef(false);
  const user = getStoredUser();
  useLaunchScreen();

  async function checkService() {
    if (checkingService.current) return;
    checkingService.current = true;
    try {
      const response = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(7000) });
      const data = await response.json();
      setService(response.ok && data.status === 'healthy' ? 'ready' : 'down');
    } catch { setService('down'); }
    finally { checkingService.current = false; }
  }

  useEffect(() => {
    document.documentElement.classList.add('ibtikar-mobile');
    void checkService();
    const onOnline = () => { setConnected(true); void checkService(); };
    const onOffline = () => setConnected(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const connectionTimer = window.setInterval(() => { if (!document.hidden) void checkService(); }, 15000);
    if (!native) return () => { clearInterval(connectionTimer); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
    const handles = [
      Network.addListener('networkStatusChange', status => { setConnected(status.connected); if (status.connected) void checkService(); }),
      App.addListener('appStateChange', ({ isActive }) => { if (isActive) { void checkService(); window.dispatchEvent(new Event('focus')); } }),
      App.addListener('appUrlOpen', ({ url }) => {
        const incoming = new URL(url);
        // Accept only our custom app link, never arbitrary external redirects.
        if (incoming.protocol === 'ibtikar-local:' && incoming.hostname === 'app') navigate(`${incoming.pathname || '/'}${incoming.search}${incoming.hash}`);
      }),
    ];
    void StatusBar.setStyle({ style: Style.Dark });
    return () => { handles.forEach(handle => void handle.then(h => h.remove())); clearInterval(connectionTimer); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  useEffect(() => {
    if (!native) return;
    const listener = App.addListener('backButton', async ({ canGoBack }) => {
      const close = document.querySelector<HTMLButtonElement>('[aria-label="إغلاق القائمة"]');
      if (document.querySelector('.workspace-sidebar[data-open="true"]') && close) { close.click(); return; }
      if (!await mayLeave()) return;
      if (canGoBack && location.pathname !== '/') navigate(-1);
      else if (location.pathname !== '/') navigate('/');
      else await App.minimizeApp();
    });
    return () => { void listener.then(h => h.remove()); };
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (!native) return;
    const handleClick = (event: MouseEvent) => {
      const anchor = (event.target as Element)?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || event.defaultPrevented) return;
      if (anchor.download && /^(blob:|data:)/.test(anchor.href)) {
        event.preventDefault();
        void shareDownload(anchor.href, anchor.download).catch(error => setMessage(`تعذّر حفظ الملف: ${error.message}`));
        return;
      }
      const url = new URL(anchor.href, window.location.href);
      if (['https:', 'http:'].includes(url.protocol) && url.origin !== window.location.origin) {
        event.preventDefault();
        void Browser.open({ url: url.href });
      }
    };
    // Export helpers create detached anchors, so native export must also cover programmatic clicks.
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && /^(blob:|data:)/.test(this.href)) {
        void shareDownload(this.href, this.download).catch(error => setMessage(`تعذّر حفظ الملف: ${error.message}`));
      } else originalClick.call(this);
    };
    document.addEventListener('click', handleClick);
    return () => { document.removeEventListener('click', handleClick); HTMLAnchorElement.prototype.click = originalClick; };
  }, []);

  return <div className="mobile-app-shell" dir="rtl">
    {(!connected || service === 'down') && <div role="status" className="mobile-connection">
      <WifiOff size={18} aria-hidden="true" />
      <span>{!connected ? 'الاتصال غير متاح. سنعيد المحاولة تلقائيًا.' : temporaryDemo ? 'كمبيوتر التجربة غير متصل. تأكد من تشغيل مشغّل التجربة عن بُعد على الكمبيوتر.' : wifiDemo ? 'تأكد من اتصال الهاتف والكمبيوتر بنفس شبكة الواي فاي وتشغيل مشغّل التجربة.' : localDemo ? (native ? 'وصّل الهاتف بالكمبيوتر وافتح مشغّل التجربة للاتصال بالخادم المحلي.' : 'الخادم المحلي غير متصل. جارٍ إعادة المحاولة تلقائيًا.') : 'تعذّر الاتصال بالخادم. سنعيد المحاولة تلقائيًا.'}</span>
      <button aria-label="إعادة محاولة الاتصال" onClick={() => { void checkService(); window.dispatchEvent(new Event('focus')); }}><RefreshCw size={18} /></button>
    </div>}
    {!user && location.pathname !== '/' && <div className="mobile-guest-nav"><Link to="/"><ArrowRight size={18} /> الرئيسية</Link></div>}
    <Outlet />
    <NativeNotifications />
    {message && <div className="mobile-toast" role="alert">{message}<button aria-label="إغلاق الرسالة" onClick={() => setMessage('')}><X size={18} /></button></div>}
  </div>;
}
