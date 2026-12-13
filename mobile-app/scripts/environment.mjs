export function isPrivateIPv4(host) {
  const parts=host.split('.').map(Number);
  if(parts.length!==4||parts.some(p=>!Number.isInteger(p)||p<0||p>255))return false;
  return parts[0]===10||(parts[0]===172&&parts[1]>=16&&parts[1]<=31)||(parts[0]===192&&parts[1]===168);
}
export function mobileEnvironment(env) {
  const origin = (env.MOBILE_API_ORIGIN || 'http://127.0.0.1:5930').replace(/\/+$/, '');
  const url = new URL(origin);
  const temporary=env.MOBILE_TEMPORARY_TUNNEL==='true';
  if(temporary && (url.protocol!=='https:' || !/^[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com$/.test(url.hostname) || url.port))throw new Error('Temporary demo builds require an HTTPS Quick Tunnel origin.');
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)||(env.MOBILE_LOCAL_WIFI==='true'&&isPrivateIPv4(url.hostname));
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error('MOBILE_API_ORIGIN must be an origin without paths or credentials.');
  if (!local && env.MOBILE_ALLOW_REMOTE !== 'true') throw new Error('Remote builds need explicit MOBILE_ALLOW_REMOTE=true. Local development never connects to production.');
  if (!local && url.protocol !== 'https:') throw new Error('Remote APIs must use HTTPS.');
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid API protocol.');
  return { origin: url.origin, local, ...(temporary?{temporary:true}:{}) };
}
