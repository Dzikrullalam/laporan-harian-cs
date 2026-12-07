// Read-only production verification; does not create test reports.
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, doc, getDocFromServer, collection, query, where, getDocsFromServer, terminate } from 'firebase/firestore';
import assert from 'node:assert/strict';
const config=JSON.parse(await readFile(new URL('../public/firebase-config.json',import.meta.url),'utf8'));
const {workspaceId:key}=JSON.parse(await readFile(new URL('../public/app-config.json',import.meta.url),'utf8'));
const app=initializeApp(config,'read-only-live-check');
const db=getFirestore(app);
try {
  const workspace=await getDocFromServer(doc(db,'workspaces',key));
  assert.equal(workspace.data().active,true);
  const expectedRoster=JSON.parse(await readFile(new URL('../data/roster.json',import.meta.url),'utf8'));
  assert.equal(workspace.data().roster.length,expectedRoster.length);
  assert(workspace.data().roster.every(person=>person.name===person.name.toLocaleUpperCase('id-ID') && person.name!=='RND'));
  const targets=await getDocFromServer(doc(db,'workspaces',key,'settings','targets'));
  if(targets.exists()){
    assert.equal(targets.data().values.length,8);
    assert(targets.data().values.every(value=>value===null||(Number.isInteger(value)&&value>=1&&value<=99999)));
  }
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
  await getDocsFromServer(query(collection(db,'workspaces',key,'daily'),where('date','==',date)));
  await getDocsFromServer(query(collection(db,'workspaces',key,'daily'),where('csCode','==','CS 001'),where('date','>=','2020-01-01'),where('date','<=',date)));
  const monday=new Date(date);monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  await getDocsFromServer(query(collection(db,'workspaces',key,'daily'),where('date','>=',monday.toISOString().slice(0,10)),where('date','<=',date)));
  const history=await getDocsFromServer(query(collection(db,'workspaces',key,'daily'),where('date','<=',date)));
  const locks=await getDocsFromServer(collection(db,'workspaces',key,'targetDays'));
  const locked=new Map(locks.docs.map(snapshot=>[snapshot.id,snapshot.data().values]));
  for(const snapshot of history.docs) assert(locked.has(snapshot.data().date),'Tanggal laporan harus memiliki target terkunci.');
  for(const values of locked.values()) assert(values.length===8 && values.every(value=>value===null||(Number.isInteger(value)&&value>=1&&value<=99999)));
  for(const ref of [doc(db,'workspaces','f'.repeat(64)),doc(db,'daily',date+'|CS 001')]) {
    await assert.rejects(getDocFromServer(ref),error=>error.code==='permission-denied');
  }
  await assert.rejects(getDocsFromServer(collection(db,'workspaces')),error=>error.code==='permission-denied');
  console.log('Produksi: alamat utama tanpa login membaca daftar CS kapital tanpa RND, pengaturan target, dan kueri laporan; workspace lain, daftar workspace, dan koleksi lama ditolak. Tidak ada laporan uji ditulis.');
} finally {await terminate(db);await deleteApp(app);}
