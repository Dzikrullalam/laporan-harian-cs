// Apply the requested display-name cleanup to the active roster only.
// Historical daily and weekly report documents are not deleted.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const require=createRequire(import.meta.url);
const cliAuth=require('firebase-tools/lib/auth');
const {requireAuth}=require('firebase-tools/lib/requireAuth');
const {Client}=require('firebase-tools/lib/apiv2');
const project='laporan-harian-cs-1189f';
const {workspaceId}=JSON.parse(await readFile(new URL('../public/app-config.json',import.meta.url),'utf8'));
const account=cliAuth.getGlobalDefaultAccount();
if(!account)throw new Error('Login Firebase CLI terlebih dahulu.');
const options={project,nonInteractive:true};cliAuth.setActiveAccount(options,account);await requireAuth(options);
const client=new Client({urlPrefix:'https://firestore.googleapis.com',apiVersion:'v1',auth:true});
const path=`projects/${project}/databases/(default)/documents/workspaces/${workspaceId}`;
const before=(await client.get(path)).body;
const original=before.fields?.roster?.arrayValue?.values;
if(!Array.isArray(original))throw new Error('Daftar CS tidak tersedia.');
const cleaned=[];
for(const entry of original){
  const fields=entry.mapValue?.fields;
  if(typeof fields?.name?.stringValue!=='string'||typeof fields?.code?.stringValue!=='string'||typeof fields?.team?.stringValue!=='string')
    throw new Error('Format daftar CS tidak valid. Tidak ada perubahan diterapkan.');
  const name=fields.name.stringValue.trim().toLocaleUpperCase('id-ID');
  if(name==='RND')continue;
  cleaned.push({mapValue:{fields:{...fields,name:{stringValue:name}}}});
}
if(!cleaned.length)throw new Error('Daftar hasil kosong. Tidak ada perubahan diterapkan.');
await client.patch(path,{fields:{roster:{arrayValue:{values:cleaned}}}},{queryParams:{
  'updateMask.fieldPaths':'roster','currentDocument.updateTime':before.updateTime
}});
const verified=(await client.get(path)).body.fields.roster.arrayValue.values;
if(verified.length!==cleaned.length||verified.some(entry=>entry.mapValue.fields.name.stringValue==='RND'))
  throw new Error('Verifikasi daftar CS tidak sesuai.');
const roster=verified.map(entry=>{
  const fields=entry.mapValue.fields;
  return [fields.code.stringValue,fields.name.stringValue,fields.team.stringValue];
});
await writeFile(new URL('../data/roster.json',import.meta.url),JSON.stringify(roster,null,2)+'\n');
console.log('Daftar CS aktif diperbarui: '+original.length+' → '+roster.length+'. Nama kapital; RND dihapus dari roster.');
