import { writeFile } from 'node:fs/promises';
import plist from 'plist';
const team=process.env.APPLE_TEAM_ID,method=process.env.IOS_EXPORT_METHOD||'debugging';
if(!/^[A-Za-z0-9]{10}$/.test(team||''))throw new Error('APPLE_TEAM_ID is required.');
if(!['debugging','release-testing','app-store-connect'].includes(method))throw new Error('Invalid IOS_EXPORT_METHOD.');
await writeFile(process.argv[2],plist.build({method,teamID:team,signingStyle:'automatic',manageAppVersionAndBuildNumber:false}));
