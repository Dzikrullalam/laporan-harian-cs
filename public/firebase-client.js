import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {
  initializeFirestore, memoryLocalCache, collection, doc, query, where,
  onSnapshot, setDoc, serverTimestamp, connectFirestoreEmulator, runTransaction,
  getDocsFromServer, orderBy, limit
} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

const PROJECT_ID = 'laporan-harian-cs-1189f';
let db, accessKey;

export async function connect(key) {
  accessKey = key;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  // Emulator use is explicit and restricted to a local hostname.
  const emulate = local && new URLSearchParams(location.search).get('emulator') === '1';
  let config;
  if (emulate) {
    config = { projectId: 'demo-laporan-harian-cs', apiKey: 'demo-key', authDomain: 'localhost' };
  } else {
    for (const url of ['/__/firebase/init.json', '/firebase-config.json']) {
      try {
        const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
        if (response.ok) {
          const candidate = await response.json();
          if (candidate.apiKey && candidate.projectId === PROJECT_ID) { config = candidate; break; }
        }
      } catch { /* Try the explicit web-app configuration next. */ }
    }
    if (!config) throw new Error('Konfigurasi Firebase belum tersedia. Daftarkan Web App pada project laporan-harian-cs-1189f dan hubungkan ke Hosting; lihat panduan deploy.');
  }
  const app = initializeApp(config);
  db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (emulate) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
 }

export const watchWorkspace = (next, fail) => onSnapshot(doc(db, 'workspaces', accessKey), next, fail);
export const watchRecord = (section, key, next, fail) => onSnapshot(doc(db, 'workspaces', accessKey, section, key), { includeMetadataChanges: true }, next, fail);
export function watchDaily({ date, csCode, dates, startDate, endDate }, next, fail) {
  const constraints = [];
  if (date) constraints.push(where('date', '==', date));
  if (dates) constraints.push(where('date', 'in', dates));
  if (startDate) constraints.push(where('date', '>=', startDate));
  if (endDate) constraints.push(where('date', '<=', endDate));
  if (csCode) constraints.push(where('csCode', '==', csCode));
  return onSnapshot(query(collection(db, 'workspaces', accessKey, 'daily'), ...constraints), { includeMetadataChanges: true }, next, fail);
}
export async function saveRecord(section,key,patch) {
  const record=doc(db,'workspaces',accessKey,section,key);
  if (section!=='daily') return setDoc(record,{...patch,updatedAt:serverTimestamp()},{merge:true});
  return runTransaction(db,async transaction=>{
    const lock=doc(db,'workspaces',accessKey,'targetDays',patch.date);
    const snapshot=await transaction.get(lock);
    let values;
    if (snapshot.exists()) values=snapshot.data().values;
    else {
      const settings=await transaction.get(doc(db,'workspaces',accessKey,'settings','targets'));
      const configured=settings.exists() ? settings.data() : {};
      values=(configured.values ?? [20,50,20,null,3,5,null,10]).slice();
      if (new Date(patch.date).getUTCDay()===4) values[1]=configured.thursdayTarget ?? 300;
      transaction.set(lock,{date:patch.date,values,createdAt:serverTimestamp()});
    }
    transaction.set(record,{...patch,updatedAt:serverTimestamp()},{merge:true});
    return values;
  });
}

export const watchTargets = (next, fail) => onSnapshot(doc(db, 'workspaces', accessKey, 'settings', 'targets'), { includeMetadataChanges: true }, next, fail);
export const watchTargetDays = (next,fail) => onSnapshot(collection(db,'workspaces',accessKey,'targetDays'),{includeMetadataChanges:true},next,fail);
export async function saveTargets(values,thursdayTarget=300) {
  // Freeze past gaps too, so a completed week's denominator cannot change later.
  const [locks,first]=await Promise.all([
    getDocsFromServer(collection(db,'workspaces',accessKey,'targetDays')),
    getDocsFromServer(query(collection(db,'workspaces',accessKey,'daily'),orderBy('date'),limit(1)))
  ]);
  const locked=new Set(locks.docs.map(doc=>doc.id));
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
  const oldest=first.empty ? today : first.docs[0].data().date;
  const pending=[];
  for (let date=oldest;date<=today;) {
    if (!locked.has(date)) pending.push(date);
    const next=new Date(date);next.setUTCDate(next.getUTCDate()+1);date=next.toISOString().slice(0,10);
  }
  for (let offset=0;offset<pending.length;offset+=200) await runTransaction(db,async transaction=>{
    const settings=await transaction.get(doc(db,'workspaces',accessKey,'settings','targets'));
    const configured=settings.exists() ? settings.data() : {};
    const refs=pending.slice(offset,offset+200).map(date=>doc(db,'workspaces',accessKey,'targetDays',date));
    const snapshots=await Promise.all(refs.map(ref=>transaction.get(ref)));
    snapshots.forEach((snapshot,i)=>{
      if (snapshot.exists()) return;
      const date=refs[i].id, dayValues=(configured.values ?? [20,50,20,null,3,5,null,10]).slice();
      if (new Date(date).getUTCDay()===4) dayValues[1]=configured.thursdayTarget ?? 300;
      transaction.set(refs[i],{date,values:dayValues,createdAt:serverTimestamp()});
    });
  });
  await setDoc(doc(db,'workspaces',accessKey,'settings','targets'),{values,thursdayTarget,updatedAt:serverTimestamp()});
}
