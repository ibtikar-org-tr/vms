import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import type { AppEnv } from '../types/hono';
import { mobilePushConfigured } from '../services/mobile-push.service';
export const mobilePushRoute=new Hono<AppEnv>();
mobilePushRoute.get('/mobile/push/status',c=>c.json({configured:mobilePushConfigured(c.env)}));
mobilePushRoute.post('/mobile/push/devices',zValidator('json',z.object({deviceId:z.string().uuid(),platform:z.enum(['android','ios']),token:z.string().min(16).max(4096)}).strict()),async c=>{
  const {deviceId,platform,token}=c.req.valid('json');
  const member=c.get('authUser').membershipNumber;
  // Registration identity is always the authenticated account, never client input.
  await c.env.VMS_DB.prepare('DELETE FROM mobile_push_devices WHERE platform=? AND token=? AND device_id<>?').bind(platform,token,deviceId).run();
  await c.env.VMS_DB.prepare(`INSERT INTO mobile_push_devices(device_id,membership_number,platform,token) VALUES(?,?,?,?)
    ON CONFLICT(device_id) DO UPDATE SET membership_number=excluded.membership_number,platform=excluded.platform,token=excluded.token,enabled=1,updated_at=datetime('now')`).bind(deviceId,member,platform,token).run();
  return c.json({ok:true,configured:mobilePushConfigured(c.env)});
});
mobilePushRoute.delete('/mobile/push/devices/:deviceId',zValidator('param',z.object({deviceId:z.string().uuid()})),async c=>{
  await c.env.VMS_DB.prepare('DELETE FROM mobile_push_devices WHERE device_id=? AND membership_number=?').bind(c.req.valid('param').deviceId,c.get('authUser').membershipNumber).run();
  return c.json({ok:true});
});
