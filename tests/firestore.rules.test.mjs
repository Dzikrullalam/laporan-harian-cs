import { readFile } from 'node:fs/promises';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, collectionGroup, query, where, serverTimestamp, updateDoc, deleteDoc, deleteField, writeBatch } from 'firebase/firestore';
let env, db;
const key='a'.repeat(64), inactive='b'.repeat(64), unknown='c'.repeat(64);
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
const id=day+'|CS 001';
const ref=(section='daily',recordId=id,workspace=key)=>doc(db,'workspaces',workspace,section,recordId);
const fields=(csCode='CS 001',date=day)=>({csCode,date,numbers:[20,50,20,20,3,5,0,10],updatedAt:serverTimestamp()});
before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-laporan-harian-cs',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),'workspaces',key,'targetDays',day),{date:day,values:[20,50,20,null,3,5,null,10],createdAt:serverTimestamp()});
    for(const [token,active] of [[key,true],[inactive,false],['d'.repeat(64),true]]) await setDoc(doc(context.firestore(),'workspaces',token),{active,roster:[{code:'CS 001',name:'Uji',team:'DMF 1'}]});
  });
  db=env.unauthenticatedContext().firestore();
});
after(async()=>{await env?.cleanup();});

test('tautan aktif membuka roster dan laporan tanpa autentikasi',async()=>{
  await assertSucceeds(getDoc(doc(db,'workspaces',key)));
  await assertSucceeds(getDoc(ref()));
  await assertSucceeds(setDoc(ref(),fields()));
  await assertSucceeds(getDocs(collection(db,'workspaces',key,'daily')));
});
test('tanpa kode yang valid, data dan daftar tautan tidak dapat dibaca',async()=>{
  for(const token of [unknown,inactive,'singkat']) {
    await assertFails(getDoc(doc(db,'workspaces',token)));
    await assertFails(getDoc(ref('daily',id,token)));
    await assertFails(setDoc(ref('daily',id,token),fields()));
    await assertFails(getDocs(collection(db,'workspaces',token,'daily')));
  }
  await assertFails(getDocs(collection(db,'workspaces')));
  await assertFails(getDocs(collectionGroup(db,'daily')));
  await assertFails(getDoc(doc(db,'daily',id)));
  await assertFails(getDocs(collection(db,'users')));
});
test('pengguna tautan tidak dapat membuat, mengubah, atau mengaktifkan kode akses',async()=>{
  await assertFails(setDoc(doc(db,'workspaces',unknown),{active:true}));
  await assertFails(updateDoc(doc(db,'workspaces',inactive),{active:true}));
  await assertFails(updateDoc(doc(db,'workspaces',key),{active:false}));
  await assertFails(updateDoc(doc(db,'workspaces',key),{roster:[]}));
  await assertFails(deleteDoc(doc(db,'workspaces',key)));
});
test('semua pemilik tautan dapat mengisi capaian, absensi, dan catatan bersama',async()=>{
  await assertSucceeds(updateDoc(ref(),{attendance:'Hadir',notes:'Catatan Zoom',updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(ref('daily',day+'|CS 002'),fields('CS 002')));
  await assertSucceeds(updateDoc(ref(),{numbers:Array(8).fill(0),updatedAt:serverTimestamp()}));
});
test('kueri rekap harian dan mingguan yang dipakai aplikasi diizinkan',async()=>{
  const reports=collection(db,'workspaces',key,'daily');
  await assertSucceeds(getDocs(query(reports,where('date','==',day))));
  await assertSucceeds(getDocs(query(reports,where('csCode','==','CS 001'),where('date','in',[day,'2020-01-01']))));
});
test('angka harus delapan bilangan bulat dari 0 sampai 99999',async()=>{
  for(const numbers of [[1],Array(8).fill(-1),Array(8).fill(.5),Array(8).fill(100000),Array(8).fill('1')])
    await assertFails(updateDoc(ref(),{numbers,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref(),{numbers:Array(8).fill(99999),updatedAt:serverTimestamp()}));
});
test('tanggal, kode CS, field tambahan, dan waktu server divalidasi',async()=>{
  await assertFails(setDoc(ref('daily','2099-01-01|CS 001'),fields('CS 001','2099-01-01')));
  await assertFails(setDoc(ref('daily','2020-02-31|CS 001'),fields('CS 001','2020-02-31')));
  await assertFails(setDoc(ref('daily',day+'|CS 095'),fields('CS 095')));
  await assertFails(updateDoc(ref(),{extra:true,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(),{csCode:'CS 002',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(),{updatedAt:'bukan timestamp'}));
  await assertFails(updateDoc(ref(),{date:deleteField(),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(),{notes:'x'.repeat(2001),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref(),{attendance:'Asal',updatedAt:serverTimestamp()}));
});
test('evaluasi bersama harus memenuhi schema pada create dan update',async()=>{
  const weekly=ref('weekly','2020-01-06|CS 001');
  await assertSucceeds(setDoc(weekly,{date:'2020-01-06',csCode:'CS 001',audit:'Sesuai',grade:'A',notes:'Evaluasi',updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(weekly,{grade:'B',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(weekly,{audit:'Invalid',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(weekly,{grade:'x'.repeat(31),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(weekly,{notes:'x'.repeat(2001),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(weekly,{audit:deleteField(),updatedAt:serverTimestamp()}));
});
test('laporan tidak dapat dihapus dan subkoleksi lain tetap tertutup',async()=>{
  await assertFails(deleteDoc(ref()));
  await assertFails(deleteDoc(ref('weekly','2020-01-06|CS 001')));
  await assertFails(setDoc(doc(db,'workspaces',key,'settings','config'),{active:true}));
});
test('status dapat disimpan pada laporan baru maupun lama tanpa mengubah capaian dan absensi',async()=>{
  const statusOnly=ref('daily',day+'|CS 003');
  await assertSucceeds(setDoc(statusOnly,{date:day,csCode:'CS 003',reportStatus:'sent',updatedAt:serverTimestamp()}));
  const before=(await getDoc(ref())).data();
  await assertSucceeds(updateDoc(ref(),{reportStatus:'missing',updatedAt:serverTimestamp()}));
  const after=(await getDoc(ref())).data();
  if(JSON.stringify(before.numbers)!==JSON.stringify(after.numbers)||before.attendance!==after.attendance||before.notes!==after.notes)
    throw new Error('Perubahan status mengubah isi laporan.');
  await assertSucceeds(updateDoc(ref(),{reportStatus:'sent',updatedAt:serverTimestamp()}));
});
test('status di luar pilihan yang tersedia ditolak pada create dan update',async()=>{
  for(const reportStatus of ['Invalid','Belum Lapor',true,0,null,[]]) {
    await assertFails(updateDoc(ref(),{reportStatus,updatedAt:serverTimestamp()}));
    await assertFails(setDoc(ref('daily',day+'|CS 004'),{...fields('CS 004'),reportStatus}));
  }
});
test('target bersama dapat dibaca dan diedit tanpa mengubah metadata workspace',async()=>{
  const targets=ref('settings','targets');
  await assertSucceeds(getDoc(targets));
  await assertSucceeds(setDoc(targets,{values:[20,50,20,20,3,5,null,10],updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(targets,{values:Array(8).fill(null),updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(targets,{values:Array(8).fill(99999),updatedAt:serverTimestamp()}));
  await assertFails(deleteDoc(targets));
  await assertFails(getDocs(collection(db,'workspaces',key,'settings')));
  await assertFails(getDoc(ref('settings','targets',inactive)));
  await assertFails(setDoc(ref('settings','targets',inactive),{values:Array(8).fill(1),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(db,'workspaces',key),{active:false}));
});
test('validasi target berlaku pada create dan update',async()=>{
  const targets=ref('settings','targets');
  const fresh=ref('settings','targets','d'.repeat(64));
  for(const values of [[1],Array(8).fill(0),Array(8).fill(-1),Array(8).fill(.5),Array(8).fill(100000),Array(8).fill('10'),Array(9).fill(1),'invalid']) {
    await assertFails(setDoc(fresh,{values,updatedAt:serverTimestamp()}));
    await assertFails(updateDoc(targets,{values,updatedAt:serverTimestamp()}));
  }
  await assertFails(updateDoc(targets,{values:deleteField(),updatedAt:serverTimestamp()}));
  await assertFails(setDoc(fresh,{updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(targets,{extra:'x'.repeat(10000),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(targets,{updatedAt:'bukan timestamp'}));
});
test('laporan pertama harus mengunci target secara atomik dan target Kamis memakai 300',async()=>{
  await assertSucceeds(setDoc(ref('settings','targets'),{values:[20,50,20,null,3,5,null,10],thursdayTarget:300,updatedAt:serverTimestamp()}));
  const date='2020-01-02';
  await assertFails(setDoc(ref('daily',date+'|CS 001'),fields('CS 001',date)));
  await assertFails(setDoc(ref('targetDays',date),{date,values:[20,50,20,null,3,5,null,10],createdAt:serverTimestamp()}));
  const batch=writeBatch(db);
  batch.set(ref('targetDays',date),{date,values:[20,300,20,null,3,5,null,10],createdAt:serverTimestamp()});
  batch.set(ref('daily',date+'|CS 001'),fields('CS 001',date));
  await assertSucceeds(batch.commit());
  await assertSucceeds(getDocs(collection(db,'workspaces',key,'targetDays')));
  const lock=ref('targetDays',date);
  await assertFails(updateDoc(lock,{values:Array(8).fill(1)}));
  await assertFails(deleteDoc(lock));
  await assertFails(setDoc(lock,{date,values:[20,300,20,null,3,5,null,10],createdAt:serverTimestamp()}));
});
test('perubahan target dan koreksi laporan tidak mengubah snapshot tanggal',async()=>{
  const date='2020-01-02';
  await assertSucceeds(updateDoc(ref('settings','targets'),{values:Array(8).fill(90),thursdayTarget:600,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref('daily',date+'|CS 001'),{numbers:Array(8).fill(0),updatedAt:serverTimestamp()}));
  const actual=(await getDoc(ref('targetDays',date))).data().values;
  if(actual[1]!==300||actual[0]!==20)throw new Error('Target terkunci ikut berubah.');
});
test('snapshot menolak nilai palsu, tanggal mendatang, field tambahan, dan akses workspace lain',async()=>{
  const date='2020-01-03';
  const lock=ref('targetDays',date);
  for(const patch of [{values:Array(8).fill(1)},{extra:true},{createdAt:'invalid'},{date:'2020-01-04'}])
    await assertFails(setDoc(lock,{date,values:Array(8).fill(90),createdAt:serverTimestamp(),...patch}));
  await assertFails(setDoc(ref('targetDays','2099-01-01'),{date:'2099-01-01',values:Array(8).fill(90),createdAt:serverTimestamp()}));
  await assertFails(getDocs(collection(db,'workspaces',inactive,'targetDays')));
  await assertFails(setDoc(ref('targetDays',date,inactive),{date,values:Array(8).fill(90),createdAt:serverTimestamp()}));
  await assertSucceeds(setDoc(lock,{date,values:Array(8).fill(90),createdAt:serverTimestamp()}));
  for(const thursdayTarget of [null,0,-1,1.5,100000,'300'])
    await assertFails(updateDoc(ref('settings','targets'),{thursdayTarget,updatedAt:serverTimestamp()}));
});
test('menonaktifkan tautan langsung mencabut akses laporan',async()=>{
  await env.withSecurityRulesDisabled(async context=>{await updateDoc(doc(context.firestore(),'workspaces',key),{active:false});});
  await assertFails(getDoc(ref()));
  await assertFails(getDoc(ref('settings','targets')));
  await assertFails(updateDoc(ref(),{notes:'Tidak boleh',updatedAt:serverTimestamp()}));
});
