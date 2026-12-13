import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createWifiGateway} from '../scripts/wifi-gateway.mjs';
test('WiFi bridge forwards health and request bodies, rewrites local images and blocks internal routes',async()=>{
  const backend=http.createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    res.setHeader('content-type','application/json');res.end(JSON.stringify({url:req.url,method:req.method,body:Buffer.concat(chunks).toString(),image:'http://127.0.0.1:5931/ms/membership-app/api/images/demo'}));
  });
  await new Promise(r=>backend.listen(0,'127.0.0.1',r));
  const gateway=createWifiGateway({publicOrigin:'http://192.168.1.38:5941',backendOrigin:`http://127.0.0.1:${backend.address().port}`});
  await new Promise(r=>gateway.listen(0,'127.0.0.1',r));
  const origin=`http://127.0.0.1:${gateway.address().port}`;
  try{
    const health=await (await fetch(`${origin}/ms/membership-app/api/health`)).json();assert.equal(health.url,'/ms/membership-app/api/health');assert.ok(health.image.startsWith('http://192.168.1.38:5941/'));
    const posted=await (await fetch(`${origin}/ms/membership-app/api/upload`,{method:'POST',body:'multipart-test'})).json();assert.equal(posted.body,'multipart-test');assert.equal(posted.method,'POST');
    assert.equal((await fetch(`${origin}/ms/membership-app/api/internal/private`)).status,403);
    assert.equal((await fetch(`${origin}/ms/telegram/`)).status,503);
    assert.match(await (await fetch(origin)).text(),/<html/);
    const apk=await fetch(`${origin}/install/ibtikar-wifi.apk`,{method:'HEAD'});
    assert.match(apk.headers.get('cache-control'),/no-store/);
    assert.equal((await fetch(`${origin}/install/ibtikar-v999999.apk`)).status,404);
  }finally{await Promise.all([new Promise(r=>gateway.close(r)),new Promise(r=>backend.close(r))]);}
});
