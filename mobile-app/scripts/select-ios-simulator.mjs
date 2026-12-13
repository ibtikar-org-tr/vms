let input='';for await(const chunk of process.stdin)input+=chunk;
const devices=Object.values(JSON.parse(input).devices).flat().filter(d=>d.isAvailable&&d.name.startsWith('iPhone'));
const selected=devices.find(d=>d.state==='Booted')||devices[0];
if(!selected)throw new Error('Install an iPhone simulator runtime in Xcode first.');
process.stdout.write(selected.udid);
