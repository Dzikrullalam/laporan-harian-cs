// Provision a shared workspace using the account already authorized in Firebase CLI.
// This does not create user accounts, passwords, or service-account keys.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const cliAuth = require('firebase-tools/lib/auth');
const { requireAuth } = require('firebase-tools/lib/requireAuth');
const { Client } = require('firebase-tools/lib/apiv2');
const project = 'laporan-harian-cs-1189f';
const base = `projects/${project}/databases/(default)/documents`;
const {workspaceId:key}=JSON.parse(await readFile(new URL('../public/app-config.json',import.meta.url),'utf8'));
const roster = JSON.parse(await readFile(new URL('../data/roster.json',import.meta.url),'utf8'));
const account = cliAuth.getGlobalDefaultAccount();
if (!account) throw new Error('Login Firebase CLI terlebih dahulu.');
const options={project,nonInteractive:true};
cliAuth.setActiveAccount(options,account);
await requireAuth(options);
const client = new Client({urlPrefix:'https://firestore.googleapis.com',apiVersion:'v1',auth:true});
if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('ID workspace tidak valid.');
const path=`${base}/workspaces/${key}`;
let exists=false;
try {
  const response=await client.get(path);
  if (!response.body.fields?.active?.booleanValue) throw new Error('Workspace nonaktif; periksa Console sebelum mengaktifkan lagi.');
  exists=true;
} catch(error) {
  if (error.status!==404 && error.context?.response?.statusCode!==404 && error.original?.status!==404) throw error;
}
if (!exists) {
  await client.post(`${base}/workspaces`,{fields:{
    active:{booleanValue:true},title:{stringValue:'Laporan Harian CS · YAPEPAM'},
    createdAt:{timestampValue:new Date().toISOString()},
    roster:{arrayValue:{values:roster.map(([code,name,team])=>({mapValue:{fields:{
      code:{stringValue:code},name:{stringValue:name},team:{stringValue:team}
    }}}))}}
  }},{queryParams:{documentId:key}});
}
console.log('Workspace laporan bersama aktif; daftar CS tersedia di alamat utama aplikasi.');
