import {readFile} from 'node:fs/promises';
import {createWifiGateway} from './wifi-gateway.mjs';
const session=JSON.parse(await readFile(new URL('../artifacts/remote-session.json',import.meta.url),'utf8'));
createWifiGateway({publicOrigin:session.origin,temporaryRemote:true}).listen(5945,'127.0.0.1',()=>console.log('Temporary internet gateway ready; backend remains on loopback.'));
