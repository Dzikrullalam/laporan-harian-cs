import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { readFile } from 'node:fs/promises';
const projectId='demo-laporan-harian-cs';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080') throw new Error('Seed hanya untuk emulator lokal.');
const roster=JSON.parse(await readFile(new URL('../data/roster.json',import.meta.url),'utf8'));
const {workspaceId:key}=JSON.parse(await readFile(new URL('../public/app-config.json',import.meta.url),'utf8'));
const env=await initializeTestEnvironment({projectId});
try {
  await env.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),'workspaces',key),{active:true,title:'Demo lokal',roster:roster.map(([code,name,team])=>({code,name,team}))});
  });
  console.log('Demo tanpa login: http://127.0.0.1:5000/?emulator=1');
} finally {await env.cleanup();}
