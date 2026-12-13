import { mkdir, writeFile } from 'node:fs/promises';
const rate=44100, seconds=.9, samples=Math.floor(rate*seconds), data=Buffer.alloc(samples*2);
for(let i=0;i<samples;i++) {
  const t=i/rate, start=t<.33?0:.36, age=t-start;
  const active=age>=0&&age<.32;
  const envelope=active?Math.min(1,age/.012)*Math.exp(-age*12):0;
  const frequency=t<.33?740:988;
  data.writeInt16LE(Math.round(Math.sin(2*Math.PI*frequency*t)*envelope*12000),i*2);
}
const header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40);
const dir=new URL('../android/app/src/main/res/raw/',import.meta.url);await mkdir(dir,{recursive:true});await writeFile(new URL('ibtikar_message.wav',dir),Buffer.concat([header,data]));
