import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { Bell, Volume2 } from 'lucide-react';
import { API_BASE, apiGetJson, apiPostJson } from '../../frontend/src/api/client';
import { getAccessToken, getStoredUser } from '../../frontend/src/utils/auth';

const channelId = 'ibtikar-messages-v1';
const native = Capacitor.isNativePlatform();
const pushEnabled = import.meta.env.VITE_MOBILE_PUSH_ENABLED;
const PhoneNotifications = registerPlugin<{ scheduleTest(): Promise<void> }>('PhoneNotifications');
type Notice = { id: string; title: string; body: string; href: string; read_at: string | null };
const safeHref = (href: unknown) => typeof href === 'string' && /^\/(?!\/)/.test(href) ? href : '/operations/notifications';
function noticeId(id: string) { let hash=2166136261;for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);return (hash>>>0)%2147483646+1; }
async function deviceId() {
  const stored=await Preferences.get({key:'ibtikar-device-id'});
  if(stored.value)return stored.value;
  const value=crypto.randomUUID();await Preferences.set({key:'ibtikar-device-id',value});return value;
}
export async function unregisterCurrentDevice(token=getAccessToken()) {
  if(!native)return;
  await LocalNotifications.removeAllDeliveredNotifications();
  const pending=await LocalNotifications.getPending();
  if(pending.notifications.length)await LocalNotifications.cancel({notifications:pending.notifications.map(n=>({id:n.id}))});
  if(pushEnabled&&token) {
    try { await fetch(`${API_BASE}/mobile/push/devices/${await deviceId()}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}}); }
    finally { await PushNotifications.unregister(); }
  }
}
async function channel() {
  if(Capacitor.getPlatform()==='android')await LocalNotifications.createChannel({id:channelId,name:'إشعارات ابتكار',description:'طلبات وتحديثات المشاريع والتطوع والفعاليات',importance:5,visibility:0,vibration:true,lights:true,lightColor:'#164e40',sound:'ibtikar_message.wav'});
}
async function showNotice(notice: Notice, member: string, delay=100) {
  await LocalNotifications.schedule({notifications:[{id:noticeId(notice.id),title:notice.title,body:notice.body,channelId,isExactNotification:false,smallIcon:'ic_stat_ibtikar',sound:'ibtikar_message.wav',...(delay>500?{schedule:{at:new Date(Date.now()+delay)}}:{}),extra:{notificationId:notice.id,membershipNumber:member,href:safeHref(notice.href)}}]});
}

export function NativeNotifications() {
  const location=useLocation(),navigate=useNavigate();
  const [user,setUser]=useState(getStoredUser);
  const [permission,setPermission]=useState('prompt');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{const update=()=>setUser(getStoredUser());window.addEventListener('member-auth-updated',update);return()=>window.removeEventListener('member-auth-updated',update);},[]);

  useEffect(()=>{
    if(!native)return;
    let disposed=false;
    const handles=[
      LocalNotifications.addListener('localNotificationActionPerformed',async action=>{
        const extra=action.notification.extra;
        if(extra?.membershipNumber!==getStoredUser()?.membershipNumber)return;
        if(extra.notificationId&&!String(extra.notificationId).startsWith('device-test:'))await apiPostJson('/operations/notifications/read',{id:extra.notificationId}).catch(()=>{});
        navigate(safeHref(extra.href));
      }),
      App.addListener('appStateChange',async({isActive})=>{if(isActive){const p=await LocalNotifications.checkPermissions();if(!disposed)setPermission(p.display);}}),
    ];
    void channel().then(()=>LocalNotifications.checkPermissions()).then(p=>{if(!disposed)setPermission(p.display);}).catch(()=>setStatus('تعذّر إعداد إشعارات الهاتف. أعد فتح التطبيق.'));
    return()=>{disposed=true;handles.forEach(h=>void h.then(v=>v.remove()));};
  },[navigate]);

  useEffect(()=>{
    if(!native||!user)return;
    const member=user.membershipNumber;
    let disposed=false,inFlight=false,active=true;
    const seenKey=`ibtikar-notifications-seen:${member}`;
    let seen:Set<string>|null=null;
    const poll=async()=>{
      if(disposed||!active||inFlight||permission!=='granted'||pushEnabled)return;
      inFlight=true;
      try {
        const result=await apiGetJson<{notifications:Notice[]}>('/operations/notifications');
        if(disposed||getStoredUser()?.membershipNumber!==member)return;
        if(!seen){const stored=await Preferences.get({key:seenKey});seen=new Set(stored.value?JSON.parse(stored.value):result.notifications.map(n=>n.id));}
        for(const notice of [...result.notifications].reverse()) {
          if(seen.has(notice.id))continue;
          if(!notice.read_at)await showNotice(notice,member);
          seen.add(notice.id);
        }
        await Preferences.set({key:seenKey,value:JSON.stringify([...seen].slice(-500))});
      }catch{/* Keep the in-app connection recovery and retry on the next poll. */}
      finally{inFlight=false;}
    };
    const timer=setInterval(()=>void poll(),6000);
    const resume=App.addListener('appStateChange',({isActive})=>{active=isActive;if(isActive)void poll();});
    void poll();
    return()=>{
      disposed=true;clearInterval(timer);void resume.then(h=>h.remove());
      void LocalNotifications.removeAllDeliveredNotifications();
    };
  },[user?.membershipNumber,permission]);

  useEffect(()=>{
    if(!native||!user||!pushEnabled||permission!=='granted')return;
    const member=user.membershipNumber;
    const listeners=[
      PushNotifications.addListener('registration',async token=>{
        if(getStoredUser()?.membershipNumber!==member)return;
        try {
          const result=await apiPostJson<{ok:boolean;configured:boolean},unknown>('/mobile/push/devices',{deviceId:await deviceId(),platform:Capacitor.getPlatform(),token:token.value});
          setStatus(result.configured?'هذا الهاتف مسجّل لاستقبال الإشعارات.':'الهاتف مسجّل، وإرسال الإشعارات ينتظر تفعيل الخدمة على السيرفر.');
        } catch {setStatus('تعذّر حفظ تسجيل الهاتف. أعد المحاولة عند عودة الاتصال.');}
      }),
      PushNotifications.addListener('registrationError',()=>setStatus('تعذّر تسجيل الهاتف. تحقق من إعداد خدمة الإشعارات.')),
      PushNotifications.addListener('pushNotificationActionPerformed',action=>{
        if(action.notification.data?.membership_number!==getStoredUser()?.membershipNumber)return;
        navigate(safeHref(action.notification.data?.href));
      }),
    ];
    void Promise.all(listeners).then(()=>PushNotifications.register()).catch(()=>setStatus('خدمة الإرسال تحتاج إكمال إعداداتها على السيرفر.'));
    return()=>{listeners.forEach(l=>void l.then(h=>h.remove()));};
  },[user?.membershipNumber,permission,navigate]);

  if(!native||!user||location.pathname!=='/settings')return null;
  async function enable() {
    setBusy(true);
    try{await channel();const result=await LocalNotifications.requestPermissions();setPermission(result.display);setStatus(result.display==='granted'?'إشعارات الهاتف مفعّلة. يمكنك تجربة الصوت الآن.':'الإشعارات غير مسموحة. يمكنك السماح بها من إعدادات الهاتف.');}
    catch{setStatus('تعذّر طلب الإذن. تحقق من إعدادات الهاتف.');}finally{setBusy(false);}
  }
  async function test() {
    setBusy(true);
    try{if(Capacitor.getPlatform()==='android')await PhoneNotifications.scheduleTest();else await showNotice({id:`device-test:${crypto.randomUUID()}`,title:'إشعار ابتكار التجريبي',body:'هذا إشعار حقيقي من نظام الهاتف مع الصوت والاهتزاز.',href:'/operations/notifications',read_at:null},user!.membershipNumber,5000);setStatus('سيظهر إشعار بعد لحظات. يمكنك الخروج للشاشة الرئيسية لتجربته.');}
    catch{setStatus('تعذّر جدولة الإشعار. تأكد من السماح بالإشعارات والصوت.');}finally{setBusy(false);}
  }
  return <section className="mobile-phone-notifications" aria-labelledby="phone-notifications-title">
    <h2 id="phone-notifications-title"><Bell size={22}/> إشعارات الهاتف</h2>
    <p>تنبيه من نظام الهاتف بالصوت والاهتزاز عند وصول تحديث يخصك.</p>
    <p role="status">{permission==='granted'?'الإذن مفعّل على هذا الهاتف.':'اسمح بالإشعارات حتى يظهر التنبيه خارج التطبيق.'}</p>
    {permission!=='granted'?<button disabled={busy} onClick={()=>void enable()}>تفعيل إشعارات الهاتف</button>:<button disabled={busy} onClick={()=>void test()}><Volume2 size={19}/> تجربة إشعار بالصوت</button>}
    {status&&<p role="status">{status}</p>}
    {!pushEnabled&&<small>في التجربة المحلية: التحديثات تصل أثناء فتح التطبيق، وزر التجربة يختبر التنبيه بعد الخروج منه. الوصول الفوري للتحديثات والتطبيق مغلق ينتظر إعداد خدمة الإرسال على السيرفر.</small>}
  </section>;
}
