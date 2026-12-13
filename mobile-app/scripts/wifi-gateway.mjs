import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mobileEnvironment } from './environment.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf','.woff2':'font/woff2'};
export function createWifiGateway({publicOrigin,backendOrigin='http://127.0.0.1:5931',temporaryRemote=false}) {
  const origin=mobileEnvironment({MOBILE_API_ORIGIN:publicOrigin,MOBILE_LOCAL_WIFI:'true',...(temporaryRemote?{MOBILE_TEMPORARY_TUNNEL:'true',MOBILE_ALLOW_REMOTE:'true'}:{})}).origin;
  const upstream=new URL(backendOrigin);
  if(upstream.hostname!=='127.0.0.1')throw new Error('The gateway backend must remain on loopback.');
  const server=http.createServer(async(req,res)=>{
    let url,decoded;
    try{url=new URL(req.url,'http://localhost');decoded=decodeURIComponent(url.pathname);}catch{res.writeHead(400).end();return;}
    if(url.pathname.startsWith('/ms/membership-app/')){
      if(/\/internal(?:\/|$)/i.test(decoded)){res.writeHead(403).end();return;}
      const proxy=http.request({hostname:'127.0.0.1',port:upstream.port||80,path:url.pathname+url.search,method:req.method,headers:{...req.headers,host:upstream.host,'accept-encoding':'identity'}},response=>{
        const headers={...response.headers};
        if((headers['content-type']||'').includes('application/json')){
          const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>{
            let body=Buffer.concat(chunks).toString('utf8');
            for(const old of ['http://127.0.0.1:5930','http://127.0.0.1:5931','http://localhost:5930','http://localhost:5931'])body=body.replaceAll(old,origin);
            delete headers['content-length'];delete headers['transfer-encoding'];
            res.writeHead(response.statusCode,headers);res.end(body);
          });
        }else{res.writeHead(response.statusCode,headers);response.pipe(res);}
      });
      proxy.on('error',()=>{if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Local server is unavailable.'}));});
      req.pipe(proxy);return;
    }
    if(url.pathname.startsWith('/ms/')){res.writeHead(503,{'Content-Type':'application/json'}).end(JSON.stringify({error:'هذه الخدمة الخارجية غير مهيأة في التجربة المحلية.'}));return;}
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
    try{
      let file;
      const versioned=url.pathname.match(/^\/install\/(ibtikar-v\d+\.apk)$/);
      if(url.pathname==='/install/ibtikar-wifi.apk')file=resolve(root,'artifacts/ibtikar-wifi-debug.apk');
      else if(versioned)file=resolve(root,'artifacts',versioned[1]);
      else{
        const web=resolve(root,'www');file=resolve(web,'.'+decodeURIComponent(url.pathname));
        if(file!==web&&!file.startsWith(web+sep)){res.writeHead(403).end();return;}
        try{if(!(await stat(file)).isFile())file=resolve(web,'index.html');}catch{file=resolve(web,'index.html');}
      }
      const apk=file.endsWith('.apk');res.setHeader('Content-Type',apk?'application/vnd.android.package-archive':mime[extname(file)]||'application/octet-stream');
      if(apk){
        res.setHeader('Content-Disposition',`attachment; filename="${versioned?versioned[1]:'ibtikar-wifi.apk'}"`);
        res.setHeader('Cache-Control','no-store, no-cache, must-revalidate');
        res.setHeader('Pragma','no-cache');
        res.setHeader('Expires','0');
      }
      res.end(req.method==='HEAD'?undefined:await readFile(file));
    }catch{res.writeHead(404).end();}
  });
  server.on('upgrade',(req,socket,head)=>{
    const url=new URL(req.url,'http://localhost');
    if(!/^\/ms\/membership-app\/api\/projects\/[^/]+\/notes\/ws$/.test(url.pathname)){socket.destroy();return;}
    const proxy=http.request({hostname:'127.0.0.1',port:upstream.port||80,path:url.pathname+url.search,headers:{...req.headers,host:upstream.host}});
    proxy.on('upgrade',(response,remote,remoteHead)=>{
      let headers='HTTP/1.1 101 Switching Protocols\r\n';for(let i=0;i<response.rawHeaders.length;i+=2)headers+=`${response.rawHeaders[i]}: ${response.rawHeaders[i+1]}\r\n`;
      socket.write(headers+'\r\n');if(remoteHead.length)socket.write(remoteHead);if(head.length)remote.write(head);
      socket.pipe(remote).pipe(socket);remote.on('error',()=>socket.destroy());socket.on('error',()=>remote.destroy());
    });
    proxy.on('response',response=>{socket.end(`HTTP/1.1 ${response.statusCode} Rejected\r\nConnection: close\r\n\r\n`);response.resume();});
    proxy.on('error',()=>socket.destroy());proxy.end();
  });
  return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const config=JSON.parse(await readFile(resolve(root,'artifacts/wifi-config.json'),'utf8'));
  createWifiGateway({publicOrigin:config.origin}).listen(5944,'127.0.0.1',()=>console.log('WiFi gateway ready on loopback; Windows forwarding owns the LAN endpoint.'));
}
