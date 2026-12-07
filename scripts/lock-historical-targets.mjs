// Baseline old reports using the currently available settings; never alter report data.
// New per-date target documents are immutable. Reruns skip previously locked dates.
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const auth=require('firebase-tools/lib/auth');
const {requireAuth}=require('firebase-tools/lib/requireAuth');
const {Client}=require('firebase-tools/lib/apiv2');
const project='laporan-harian-cs-1189f';
const {workspaceId}=JSON.parse(await readFile(new URL('../public/app-config.json',import.meta.url),'utf8'));
const options={project,nonInteractive:true};
const account=auth.getGlobalDefaultAccount();if(!account)throw new Error('Login Firebase CLI diperlukan.');
auth.setActiveAccount(options,account);await requireAuth(options);
const client=new Client({urlPrefix:'https://firestore.googleapis.com',apiVersion:'v1',auth:true});
const root=`projects/${project}/databases/(default)/documents/workspaces/${workspaceId}`;
async function list(collection){let pageToken;const documents=[];do {
 const result=(await client.get(`${root}/${collection}`,{queryParams:{pageSize:1000,...(pageToken?{pageToken}:{})}})).body;
 documents.push(...(result.documents??[]));pageToken=result.nextPageToken;
}while(pageToken);return documents;}
const settings=(await client.get(`${root}/settings/targets`)).body;
const values=settings.fields.values.arrayValue.values.map(value=>'nullValue' in value?null:Number(value.integerValue));
if(values.length!==8||!values.every(value=>value===null||(Number.isInteger(value)&&value>=1&&value<=99999)))throw new Error('Target tidak valid.');
const [reports,locks]=await Promise.all([list('daily'),list('targetDays')]);
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
const dates=reports.map(report=>report.fields.date?.stringValue).filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date??'')&&date<=today).sort();
const locked=new Set(locks.map(lock=>lock.fields.date.stringValue));
const pending=[];
for(let date=dates[0]??today;date<=today;){
 if(!locked.has(date))pending.push(date);
 const next=new Date(date);next.setUTCDate(next.getUTCDate()+1);date=next.toISOString().slice(0,10);
}
console.log(`Baseline target: ${JSON.stringify(values)}. ${reports.length} laporan, ${locks.length} tanggal terkunci, ${pending.length} tanggal perlu dikunci.`);
if(!process.argv.includes('--apply')){console.log('Mode baca saja; gunakan --apply untuk mengunci baseline.');process.exit(0);}
await mkdir(new URL('../.firebase/',import.meta.url),{recursive:true});
await writeFile(new URL(`../.firebase/target-baseline-${today}.json`,import.meta.url),JSON.stringify({today,settingsUpdateTime:settings.updateTime,values,pending},null,2)+'\n');
const startedAt=new Date().toISOString();
for(let start=0;start<pending.length;start+=200){
 const writes=pending.slice(start,start+200).map(date=>({
  update:{name:`${root}/targetDays/${date}`,fields:{date:{stringValue:date},values:{arrayValue:{values:values.map(value=>value===null?{nullValue:null}:{integerValue:String(value)})}},createdAt:{timestampValue:startedAt}}},currentDocument:{exists:false}
 }));
 await client.post(`projects/${project}/databases/(default)/documents:commit`,{writes});
}
const after=await list('targetDays');
const verified=new Map(after.map(lock=>[lock.fields.date.stringValue,lock.fields.values.arrayValue.values.map(value=>'nullValue' in value?null:Number(value.integerValue))]));
if(pending.some(date=>JSON.stringify(verified.get(date))!==JSON.stringify(values)))throw new Error('Verifikasi penguncian tidak sesuai.');
console.log(`Selesai: ${pending.length} tanggal historis dikunci; laporan tidak diubah.`);
