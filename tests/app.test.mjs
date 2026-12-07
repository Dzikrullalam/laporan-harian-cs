import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
const source=(await readFile(new URL('../public/app.js',import.meta.url),'utf8')).replace("cloud = await import('./firebase-client.js');",'cloud = globalThis.__cloud;');
const roster=JSON.parse(await readFile(new URL('../data/roster.json',import.meta.url),'utf8'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function setup({hasKey=false,denied=false,targets=null,now=null,lockedDays={},thursday=300}={}) {
  const dom=new JSDOM(html,{url:'https://example.test/'+(hasKey?'#akses='+'a'.repeat(64):''),runScripts:'outside-only'});
  const {window}=dom,d=window.document;
  let simulatedNow=now;
  if (now) {
    const NativeDate=window.Date;
    window.Date=class extends NativeDate {
      constructor(...args){super(...(args.length ? args : [simulatedNow]));}
      static now(){return new NativeDate(simulatedNow).getTime();}
    };
  }
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.confirm=()=>true;
  window.fetch=async()=>({ok:true,json:async()=>({workspaceId:'a'.repeat(64)})});
  const state={daily:{},weekly:{},listeners:[],writes:[],failSave:false,waitSave:null,connectCalls:0,targets,thursday,targetDays:structuredClone(lockedDays),targetWrites:[],setNow(value){simulatedNow=value;}};
  const record=(key,value)=>({id:key,exists:()=>!!value,data:()=>value,metadata:{fromCache:false}});
  window.__cloud={
    connect:async()=>{state.connectCalls++;},
    watchWorkspace(next,fail){state.workspaceNext=next;if(denied) fail({code:'permission-denied'});else next({data:()=>({active:true,roster:roster.map(([code,name,team])=>({code,name,team}))})});return()=>{};},
    watchTargetDays(next){state.locksNext=()=>next({docs:Object.entries(state.targetDays).map(([id,values])=>({id,data:()=>({date:id,values})})),metadata:{fromCache:false}});state.locksNext();return()=>{};},
    watchTargets(next){state.targetsNext=next;next(record('targets',state.targets ? {values:state.targets,thursdayTarget:state.thursday} : undefined));return()=>{};},
    async saveTargets(values,thursdayTarget){
      if(state.failTargetSave) throw {code:'permission-denied'};
      if(state.waitTargetSave) await state.waitTargetSave;
      state.targets=values;state.thursday=thursdayTarget;state.targetWrites.push(values);
      state.targetsNext(record('targets',{values,thursdayTarget:state.thursday}));
    },
    watchRecord(section,key,next){
      const listener=()=>next(record(key,state[section][key]));
      state.listeners.push(listener);listener();return()=>{state.listeners=state.listeners.filter(fn=>fn!==listener);};
    },
    watchDaily(scope,next){
      state.lastQuery=scope;
      const listener=()=>next({docs:Object.entries(state.daily).filter(([,v])=>(!scope.csCode||v.csCode===scope.csCode)&&(!scope.date||v.date===scope.date)&&(!scope.dates||scope.dates.includes(v.date))&&(!scope.startDate||v.date>=scope.startDate)&&(!scope.endDate||v.date<=scope.endDate)).map(([k,v])=>record(k,v)),metadata:{fromCache:false}});
      state.listeners.push(listener);listener();return()=>{state.listeners=state.listeners.filter(fn=>fn!==listener);};
    },
    async saveRecord(section,key,patch){
      if(state.failSave) throw {code:'permission-denied'};
      if(state.waitSave) await state.waitSave;
      if(section==='daily'&&!state.targetDays[patch.date]) {
        const values=Array.from(state.targets??[20,50,20,null,3,5,null,10]);
        if(new Date(patch.date).getUTCDay()===4)values[1]=state.thursday;
        state.targetDays[patch.date]=values;state.locksNext();
      }
      state.writes.push({section,key,patch});state[section][key]={...state[section][key],...patch};
      for(const listener of [...state.listeners]) listener();
      return state.targetDays[patch.date];
    }
  };
  new Script(source,{filename:'app.js'}).runInContext(dom.getInternalVMContext());await tick();
  const click=element=>element.click();
  const submit=form=>form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  const input=(element,value)=>{element.value=value;element.dispatchEvent(new window.Event('input',{bubbles:true}));};
  const form=()=>click(d.querySelector('[data-page=form]'));
  return {dom,window,d,state,click,submit,input,form};
}
function fillNumbers(t){for(let i=0;i<7;i++)t.input(t.d.querySelector('[name=n'+i+']'),String(i+1));}

const scoreTargets=[10,10,null,null,null,null,null,null];
function seedScore(t,code,date,a,b,status='sent') {
  t.state.daily[date+'|'+code]={date,csCode:code,numbers:[a,b,0,0,0,0,0,0],reportStatus:status};
}
function emitReports(t){for(const listener of [...t.state.listeners])listener();}
const leaderCodes=t=>[...t.d.querySelectorAll('[data-leader]')].map(row=>row.dataset.leader);

test('rekap keseluruhan menggabungkan semua tanggal dan tujuh indikator memakai target historis',async()=>{
  const baseline=[20,50,20,null,3,5,10,10],special=[20,300,20,null,3,5,10,10];
  const t=await setup({now:'2026-12-07T03:00:00Z',targets:baseline,lockedDays:{'2026-11-19':baseline,'2026-12-03':special,'2026-12-07':baseline}});try {
    t.state.daily['2026-11-19|CS 001']={date:'2026-11-19',csCode:'CS 001',numbers:[20,30,10,20,3,1,2,4],reportStatus:'sent'};
    t.state.daily['2026-12-03|CS 029']={date:'2026-12-03',csCode:'CS 029',numbers:[10,150,20,0,2,2,3,5],reportStatus:'sent'};
    t.state.daily['2026-11-19|CS 055']={date:'2026-11-19',csCode:'CS 055',numbers:[5,10,5,0,1,1,1,1],reportStatus:'sent'};
    t.state.daily['2026-12-07|CS 001']={date:'2026-12-07',csCode:'CS 001',attendance:'Tidak Hadir'};
    for(const [date,csCode,status] of [['2026-11-19','CS 002','missing'],['2026-11-01','CS 076','sent'],['2099-01-01','CS 001','sent']])
      t.state.daily[date+'|'+csCode]={date,csCode,reportStatus:status,numbers:Array(8).fill(99999)};
    const nav=[...t.d.querySelectorAll('#navigation button')];
    assert.equal(nav[nav.findIndex(button=>button.dataset.page==='settings')+1].dataset.page,'overall');
    t.click(t.d.querySelector('[data-page=overall]'));
    assert.deepEqual([...t.d.querySelectorAll('#overallMetrics strong')].map(el=>Number(el.textContent)),[93,3,3,3]);
    const rows=t.d.querySelectorAll('[data-overall-group] tbody tr');
    assert.equal(rows.length,7);
    assert.deepEqual([...rows].map(row=>Number(row.querySelector('.overall-total').textContent.replaceAll('.',''))),[35,210,35,6,4,6,10]);
    assert.equal(rows[1].querySelector('.overall-goal').textContent,(400*93).toLocaleString('id-ID'));
    selectValue(t,'overallMode','split');
    const totals=[...t.d.querySelectorAll('[data-overall-group] [data-indicator="0"] .overall-total')].map(el=>Number(el.textContent));
    assert.deepEqual(totals,[20,10,5]);
    const goals=[...t.d.querySelectorAll('[data-overall-group] [data-indicator="1"] .overall-goal')].map(el=>Number(el.textContent.replaceAll('.','')));
    assert.equal(goals.reduce((a,b)=>a+b,0),400*93);
    selectValue(t,'overallTeam','DMF 2');assert.equal(t.d.querySelectorAll('[data-overall-group]').length,1);
    assert.equal(t.d.querySelector('[data-indicator="1"] .overall-total').textContent,'150');
    seedScore(t,'CS 029','2026-12-03',30,200);emitReports(t);
    assert.equal(t.d.querySelector('[data-indicator="1"] .overall-total').textContent,'200');
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('frekuensi laporan per CS mengikuti pekan Jakarta, status laporan, dan filter DMF',async()=>{
  const t=await setup({now:'2026-12-06T17:15:00Z'});try {
    seedScore(t,'CS 001','2026-12-06',1,2);
    seedScore(t,'CS 001','2026-12-07',1,2,'missing');
    seedScore(t,'CS 001','2026-12-08',1,2);
    seedScore(t,'CS 029','2026-12-07',0,0);
    t.state.daily['2026-12-02|CS 001']={date:'2026-12-02',csCode:'CS 001',reportStatus:'sent'};
    t.click(t.d.querySelector('[data-page=overall]'));
    const count=code=>t.d.querySelector('[data-weekly-cs="'+code+'"]')?.lastElementChild.textContent;
    const weeklyTeams=()=>[...t.d.querySelectorAll('.overall-week-groups h3')].map(el=>el.textContent);
    assert.deepEqual(weeklyTeams(),['DMF 1','DMF 2','DMF 3']);
    assert(t.d.querySelector('#overallWeekGroup1').parentElement.querySelector('[data-weekly-cs="CS 029"]'));
    assert.equal(t.d.getElementById('overallWeek').value,'2026-12-07');
    assert.equal(count('CS 001'),'0 kali');
    assert.equal(count('CS 029'),'1 kali');
    const picker=t.d.getElementById('overallWeek');
    picker.value='2026-12-06';
    picker.dispatchEvent(new t.window.Event('change'));
    assert.equal(t.d.getElementById('overallWeek').value,'2026-11-30');
    assert.equal(count('CS 001'),'2 kali');
    assert.equal(count('CS 029'),'0 kali');
    selectValue(t,'overallMode','split');
    selectValue(t,'overallTeam','DMF 2');
    assert.deepEqual(weeklyTeams(),['DMF 2']);
    assert.equal(count('CS 001'),undefined);
    t.click(t.d.getElementById('overallThisWeek'));
    assert.equal(count('CS 029'),'1 kali');
    seedScore(t,'CS 029','2026-12-07',1,2,'missing');
    emitReports(t);
    assert.equal(count('CS 029'),'0 kali');
  }finally{t.dom.window.close();}
});

test('rekap kosong dan indikator tanpa target tetap tampil serta persentase tidak melebihi 100%',async()=>{
  const t=await setup({now:'2026-12-07T03:00:00Z',targets:[1,1,1,null,1,1,null,1]});try {
    t.click(t.d.querySelector('[data-page=overall]'));
    assert.match(t.d.getElementById('overallEmpty').textContent,/Belum ada/);
    assert.equal(t.d.querySelectorAll('[data-overall-group] tbody tr').length,7);
    seedScore(t,'CS 001','2026-01-01',99999,99999);emitReports(t);
    assert.equal(t.d.querySelector('[data-indicator="0"]').lastElementChild.textContent,'100%');
    assert.equal(t.d.querySelector('[data-indicator="5"]').lastElementChild.textContent,'–');
    assert.doesNotMatch(t.d.getElementById('screen').textContent,/NaN|Infinity/);
  }finally{t.dom.window.close();}
});

test('target tanggal terkunci menjaga detail, grafik, rekap harian dan keseluruhan setelah pengaturan diganti',async()=>{
  const old=[20,50,20,null,3,5,10,10];
  const t=await setup({now:'2026-12-07T03:00:00Z',targets:old,lockedDays:{'2026-12-07':old}});try {
    seedScore(t,'CS 001','2026-12-07',10,25);emitReports(t);
    const dailyGoal=t.d.querySelector('[data-achievement-group] tbody tr').children[2].textContent;
    t.click(t.d.querySelector('[data-leader-chart]'));const average=t.d.getElementById('growthAverage').textContent;
    t.state.targetsNext({exists:()=>true,data:()=>({values:Array(8).fill(900),thursdayTarget:600}),metadata:{fromCache:false}});
    assert.equal(t.d.getElementById('growthAverage').textContent,average);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.querySelector('[data-achievement-group] tbody tr').children[2].textContent,dailyGoal);
    t.click(t.d.querySelector('[data-page=overall]'));
    assert.equal(t.d.querySelector('[data-indicator="1"] .overall-goal').textContent,(50*93).toLocaleString('id-ID'));
    t.form();assert.match(t.d.querySelector('[name=n1]').closest('label').textContent,/Target 50/);
    t.input(t.d.querySelector('[name=n1]'),'30');fillNumbers(t);
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.deepEqual(t.state.targetDays['2026-12-07'],old);
  }finally{t.dom.window.close();}
});

test('Kamis otomatis 300, terkunci bagi semua CS, dan Jumat memakai target biasa',async()=>{
  const t=await setup({now:'2026-12-11T03:00:00Z',targets:[20,50,20,null,3,5,10,10]});try {
    t.form();selectValue(t,'day','2026-12-10');
    assert.match(t.d.querySelector('[name=n1]').closest('label').textContent,/Target 300/);
    fillNumbers(t);t.submit(t.d.getElementById('numbers'));await tick();
    assert.equal(t.state.targetDays['2026-12-10'][1],300);
    t.state.targetsNext({exists:()=>true,data:()=>({values:[20,80,20,null,3,5,10,10],thursdayTarget:600}),metadata:{fromCache:false}});
    assert.match(t.d.querySelector('[name=n1]').closest('label').textContent,/Target 300/);
    selectValue(t,'person','CS 002');assert.match(t.d.querySelector('[name=n1]').closest('label').textContent,/Target 300/);
    selectValue(t,'day','2026-12-11');assert.match(t.d.querySelector('[name=n1]').closest('label').textContent,/Target 80/);
  }finally{t.dom.window.close();}
});

test('grafik memakai bobot aktivitas yang sama, batas 100%, laporan kosong nol dan hari mendatang dikecualikan',async()=>{
  const t=await setup({now:'2026-11-20T14:00:00Z',targets:scoreTargets,lockedDays:{'2026-11-19':scoreTargets}});try {
    for(const [date,a,b,status] of [
      ['2026-11-16',2,2,'sent'],['2026-11-17',6,6,'sent'],['2026-11-18',4,4,'sent'],
      ['2026-11-19',99999,10,'sent'],['2026-11-20',99999,99999,'missing'],['2026-11-21',10,10,'sent']
    ]) seedScore(t,'CS 001',date,a,b,status);
    t.click(t.d.querySelector('[data-page=weekly]'));
    const points=[...t.d.querySelectorAll('#growthChart [data-chart-index]')];
    assert.deepEqual(points.map(point=>Number(point.dataset.score)),[.2,.6,.4,1,0]);
    assert.equal(t.d.getElementById('growthAverage').textContent,'44%');
    assert(points[4].classList.contains('unreported'));
    assert.equal(t.d.querySelectorAll('#growthChart .trend-line.up').length,2);
    assert.equal(t.d.querySelectorAll('#growthChart .trend-line.down').length,2);
    assert.match(t.d.querySelector('.growth-heading').textContent,/Turun 20 pp/);
    points[2].dispatchEvent(new t.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.match(t.d.getElementById('chartPointDetail').textContent,/18 November 2026.*Skor 40%.*Turun 20 pp/);
    assert.equal(points[2].getAttribute('aria-pressed'),'true');
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('peringkat mengambil lima skor rata-rata tertinggi dan tombol grafik menunjukkan skor serta periode yang sama',async()=>{
  const t=await setup({now:'2026-11-18T10:00:00Z',targets:scoreTargets});try {
    for(const date of ['2026-11-16','2026-11-17','2026-11-18']) {
      for(const [code,a,b] of [['CS 001',10,10],['CS 002',99999,0],['CS 003',6,6],['CS 004',4,4],['CS 029',3,3],['CS 055',2,2],['CS 076',10,10]])
        seedScore(t,code,date,a,b);
      t.state.daily[date+'|CS 005']={date,csCode:'CS 005',attendance:'Tidak Hadir'};
    }
    emitReports(t);
    assert.deepEqual(leaderCodes(t),['CS 001','CS 003','CS 002','CS 004','CS 029']);
    assert.deepEqual([...t.d.querySelectorAll('.leader-score')].map(el=>el.textContent),['100%','60%','50%','40%','30%']);
    assert.deepEqual([...t.d.querySelectorAll('.rank-badge')].map(el=>el.textContent),['1','2','3','4','5']);
    const average=t.d.querySelector('[data-leader="CS 003"] .leader-score').textContent;
    t.click(t.d.querySelector('[data-leader-chart="CS 003"]'));
    assert.equal(t.d.getElementById('person').value,'CS 003');
    assert.equal(t.d.getElementById('rangeStart').value,'2026-11-16');
    assert.equal(t.d.getElementById('rangeEnd').value,'2026-11-18');
    assert.equal(t.d.getElementById('growthAverage').textContent,average);
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('peringkat mengikuti DMF, mode pisah, riwayat tanggal, dan pembaruan laporan tanpa dipengaruhi pencarian nama',async()=>{
  const t=await setup({now:'2026-11-18T10:00:00Z',targets:scoreTargets});try {
    seedScore(t,'CS 001','2026-11-16',10,10);seedScore(t,'CS 029','2026-11-16',5,5);seedScore(t,'CS 055','2026-11-18',8,8);
    seedScore(t,'CS 002','2026-11-15',10,10);seedScore(t,'CS 003','2026-11-19',10,10);
    emitReports(t);assert.deepEqual(leaderCodes(t),['CS 001','CS 055','CS 029']);
    t.input(t.d.getElementById('search'),'tidak cocok');assert.deepEqual(leaderCodes(t),['CS 001','CS 055','CS 029']);
    selectValue(t,'team','DMF 2');assert.deepEqual(leaderCodes(t),['CS 029']);
    selectValue(t,'team','');selectValue(t,'summaryMode','split');
    assert.equal(t.d.querySelectorAll('[data-leader-group]').length,3);
    for(const [group,code] of [['DMF 1','CS 001'],['DMF 2','CS 029'],['DMF 3','CS 055']])
      assert.equal(t.d.querySelector('[data-leader-group="'+group+'"] [data-leader]').dataset.leader,code);
    selectValue(t,'summaryMode','combined');selectValue(t,'day','2026-11-16');
    assert.deepEqual(leaderCodes(t),['CS 001','CS 029']);
    seedScore(t,'CS 001','2026-11-16',10,10,'missing');emitReports(t);assert.deepEqual(leaderCodes(t),['CS 029']);
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('skor sama diurutkan menurut hari lapor, kenaikan skor, lalu nama secara konsisten',async()=>{
  const t=await setup({now:'2026-11-17T10:00:00Z',targets:scoreTargets});try {
    seedScore(t,'CS 001','2026-11-16',0,0);seedScore(t,'CS 001','2026-11-17',10,10);
    for(const date of ['2026-11-16','2026-11-17']) {
      seedScore(t,'CS 002',date,5,5);seedScore(t,'CS 003',date,5,5);
    }
    seedScore(t,'CS 004','2026-11-16',10,10);
    emitReports(t);
    const byName=['CS 002','CS 003'].sort((a,b)=>roster.find(([code])=>code===a)[1].localeCompare(roster.find(([code])=>code===b)[1],'id-ID'));
    assert.deepEqual(leaderCodes(t),['CS 001',...byName,'CS 004']);
    emitReports(t);assert.deepEqual(leaderCodes(t),['CS 001',...byName,'CS 004']);
  }finally{t.dom.window.close();}
});

test('grafik dan peringkat memuat ulang target yang sama dan menangani semua target kosong tanpa NaN',async()=>{
  const t=await setup({now:'2026-11-16T10:00:00Z',targets:scoreTargets});try {
    seedScore(t,'CS 001','2026-11-16',10,10);emitReports(t);
    assert.equal(t.d.querySelector('.leader-score').textContent,'100%');
    t.state.targetsNext({exists:()=>true,data:()=>({values:[20,20,null,null,null,null,null,null]}),metadata:{fromCache:false}});
    assert.equal(t.d.querySelector('.leader-score').textContent,'50%');
    t.click(t.d.querySelector('[data-leader-chart]'));
    assert.equal(t.d.getElementById('growthAverage').textContent,'50%');
    assert.equal(t.d.querySelectorAll('#growthChart [data-chart-index]').length,1);
    assert.match(t.d.getElementById('chartPointDetail').textContent,/Belum ada pembanding/);
    assert.doesNotMatch(t.d.getElementById('growthChart').outerHTML,/NaN|Infinity/);
    t.state.targetsNext({exists:()=>true,data:()=>({values:Array(8).fill(null)}),metadata:{fromCache:false}});
    assert.equal(t.d.getElementById('growthChart'),null);assert.match(t.d.getElementById('weeklyGrowth').textContent,/Atur target/);
    t.click(t.d.querySelector('[data-page=daily]'));assert.deepEqual(leaderCodes(t),[]);
    assert.match(t.d.getElementById('leaders').textContent,/Atur target/);
  }finally{t.dom.window.close();}
});

test('minggu tanpa laporan tidak membuat peringkat atau grafik buatan',async()=>{
  const t=await setup({now:'2026-11-20T10:00:00Z',targets:scoreTargets});try {
    assert.deepEqual(leaderCodes(t),[]);assert.match(t.d.getElementById('leaders').textContent,/Belum ada laporan/);
    t.click(t.d.querySelector('[data-page=weekly]'));
    assert.equal(t.d.getElementById('growthChart'),null);assert.match(t.d.getElementById('weeklyGrowth').textContent,/Belum ada laporan/);
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('persentase detail, rekap gabungan, dan per DMF dibatasi 100% tanpa mengubah angka capaian',async()=>{
  const t=await setup({targets:[20,50,20,20,3,5,null,10]});try {
    const date=t.state.lastQuery.date;
    t.state.daily[date+'|CS 001']={date,csCode:'CS 001',numbers:Array(8).fill(99999),reportStatus:'sent'};
    for(const listener of [...t.state.listeners])listener();
    const checkSummary=()=>{
      const rows=t.d.querySelectorAll('[data-achievement-group] tbody tr');
      assert.equal(rows[0].children[1].textContent,'99.999');
      for(const [i,row] of [...rows].entries()) assert.equal(row.children[3].textContent,i===5 ? '–' : '100%');
    };
    checkSummary();selectValue(t,'team','DMF 1');selectValue(t,'summaryMode','split');checkSummary();
    t.click(t.d.querySelector('[data-open="CS 001"]'));
    const rows=t.d.querySelectorAll('#detail tbody tr');
    assert.equal(rows[1].children[2].textContent,'199998');
    for(const [i,row] of [...rows].entries()) assert.equal(row.children[3].textContent,i===5 ? '–' : '100%');
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('tabel mingguan menampilkan setiap hari sekaligus dan menghitung persentase terhadap target seluruh periode',async()=>{
  const t=await setup({now:'2026-11-23T05:00:00Z',targets:[20,50,20,20,3,5,null,10],lockedDays:{'2026-11-19':[20,50,20,20,3,5,null,10]}});try {
    for(let i=0;i<7;i++) {
      const date='2026-11-'+(16+i);
      t.state.daily[date+'|CS 001']={date,csCode:'CS 001',numbers:[10,30,20,20,13,5,100,0],attendance:'Hadir',reportStatus:'sent'};
    }
    t.click(t.d.querySelector('[data-page=weekly]'));t.click(t.d.getElementById('previousWeek'));
    assert.equal(t.d.querySelector('details'),null);
    assert.equal(t.d.querySelector('#review'),null);
    assert.equal(t.d.querySelectorAll('#weeklyTable thead [data-date]').length,7);
    assert.equal(t.d.querySelector('#weeklyTable caption').textContent,'November 2026');
    const rows=t.d.querySelectorAll('#weeklyTable tbody tr');
    assert.deepEqual([...rows].map(row=>row.lastElementChild.textContent),['50%','100%','100%','100%','100%','–','0%']);
    assert.equal(rows[0].querySelector('[data-date="2026-11-16"]').textContent,'10');
    assert.equal(rows[1].querySelector('[data-date="2026-11-22"]').textContent,'50');
    assert.equal(rows[3].querySelector('[data-date="2026-11-18"]').textContent,'13');
    assert.equal(t.d.querySelector('#weeklyTable tfoot tr [data-date="2026-11-20"]').textContent,'Sudah Lapor');
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('kalender mendukung rentang lintas bulan lebih dari 30 hari dan memuat hanya CS terpilih',async()=>{
  const t=await setup({now:'2026-11-23T05:00:00Z'});try {
    for(const date of ['2026-10-14','2026-10-15','2026-11-15','2026-11-16'])
      for(const csCode of ['CS 001','CS 029']) t.state.daily[date+'|'+csCode]={date,csCode,numbers:[csCode==='CS 001'?10:90,1,1,0,1,1,1,1]};
    t.click(t.d.querySelector('[data-page=weekly]'));
    t.input(t.d.getElementById('rangeStart'),'2026-10-15');t.input(t.d.getElementById('rangeEnd'),'2026-11-15');
    t.submit(t.d.getElementById('weeklyRange'));
    assert.equal(t.state.lastQuery.startDate,'2026-10-15');assert.equal(t.state.lastQuery.endDate,'2026-11-15');
    assert.equal(t.d.querySelectorAll('#weeklyTable thead [data-date]').length,32);
    assert.equal(t.d.querySelector('#weeklyTable caption').textContent,'Oktober 2026 – November 2026');
    assert.equal(t.d.querySelectorAll('#weeklyTable [data-date="2026-10-14"]').length,0);
    assert.equal(t.d.querySelector('#weeklyTable tbody tr [data-date="2026-10-15"]').textContent,'10');
    assert.equal(t.d.querySelector('#weeklyTable tbody tr [data-date="2026-10-16"]').textContent,'0');
    selectValue(t,'person','CS 029');
    assert.equal(t.d.getElementById('rangeStart').value,'2026-10-15');
    assert.equal(t.d.querySelector('#weeklyTable tbody tr [data-date="2026-10-15"]').textContent,'90');
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('rentang terbalik dan terlalu panjang ditolak tanpa mengganti kueri aktif',async()=>{
  const t=await setup({now:'2026-11-19T05:00:00Z'});try {
    t.click(t.d.querySelector('[data-page=weekly]'));const query=t.state.lastQuery;
    t.input(t.d.getElementById('rangeStart'),'2026-11-18');t.input(t.d.getElementById('rangeEnd'),'2026-11-16');
    t.submit(t.d.getElementById('weeklyRange'));
    assert.equal(t.state.lastQuery,query);assert.match(t.d.getElementById('message').textContent,/rentang tanggal yang valid/);
    t.input(t.d.getElementById('rangeStart'),'2025-01-01');t.input(t.d.getElementById('rangeEnd'),'2026-11-19');
    t.submit(t.d.getElementById('weeklyRange'));
    assert.equal(t.state.lastQuery,query);assert.match(t.d.getElementById('message').textContent,/366 hari/);
  }finally{t.dom.window.close();}
});

test('minggu berjalan berganti otomatis pada Senin WIB dan rentang riwayat tidak ikut berganti',async()=>{
  const t=await setup({now:'2026-11-22T16:59:00Z'});try {
    t.click(t.d.querySelector('[data-page=weekly]'));
    assert.equal(t.d.getElementById('rangeStart').value,'2026-11-16');
    assert.equal(t.d.getElementById('rangeEnd').value,'2026-11-22');
    t.state.setNow('2026-11-22T17:01:00Z');t.window.dispatchEvent(new t.window.Event('focus'));
    assert.equal(t.d.getElementById('rangeStart').value,'2026-11-23');
    assert.equal(t.d.getElementById('rangeEnd').value,'2026-11-29');
    assert.equal(t.d.querySelector('#weeklyTable tbody tr [data-date="2026-11-24"]').textContent,'–');
    t.click(t.d.getElementById('previousWeek'));
    t.state.setNow('2026-11-29T17:01:00Z');t.window.dispatchEvent(new t.window.Event('focus'));
    assert.equal(t.d.getElementById('rangeStart').value,'2026-11-16');
    t.click(t.d.getElementById('currentWeek'));
    assert.equal(t.d.getElementById('rangeStart').value,'2026-11-30');
    assert.equal(t.d.getElementById('rangeEnd').value,'2026-12-06');
    assert.equal(t.d.getElementById('nextWeek').disabled,true);
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('dua aktivitas lama dijumlahkan menjadi satu dengan target 50 dan tidak bergeser saat disimpan ulang',async()=>{
  const t=await setup({targets:[20,50,20,20,3,5,10,10]});try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    t.state.daily[key]={date,csCode:'CS 001',numbers:[11,30,22,20,3,5,9,10],attendance:'Hadir',reportStatus:'sent',notes:'Riwayat'};
    for(const listener of [...t.state.listeners])listener();
    const rows=t.d.querySelectorAll('[data-achievement-group] tbody tr');
    assert.equal(rows.length,7);
    assert.equal(rows[1].children[0].textContent,'Tanya Kabar & Follow-up Potensial');
    assert.equal(rows[1].children[1].textContent,'50');
    assert.equal(rows[1].children[2].textContent,(50*roster.length).toLocaleString('id-ID'));
    t.click(t.d.querySelector('[data-open="CS 001"]'));
    const detailRows=t.d.querySelectorAll('#detail tbody tr');
    assert.equal(detailRows.length,7);assert.equal(detailRows[1].children[2].textContent,'50');
    t.d.getElementById('detail').close();t.form();
    assert.deepEqual([...t.d.querySelectorAll('#numbers input')].map(input=>Number(input.value)),[11,50,22,3,5,9,10]);
    assert.match(t.d.querySelector('[name=n1]').closest('label').textContent,/Target 50/);
    for(let i=0;i<2;i++) {t.submit(t.d.getElementById('numbers'));await tick();}
    assert.deepEqual([...t.state.daily[key].numbers],[11,50,22,0,3,5,9,10]);
    assert.equal(t.state.daily[key].notes,'Riwayat');
    assert.equal(t.d.querySelector('[name=n1]').value,'50');
    t.click(t.d.querySelector('[data-page=weekly]'));
    assert.equal(t.d.querySelectorAll('#weeklyTable tbody tr').length,7);
    assert.equal(t.d.querySelector('#weeklyTable [data-activity=\"1\"] [data-date=\"'+date+'\"] .day-count').textContent,'50');
    t.click(t.d.querySelector('[data-page=settings]'));
    assert.deepEqual([...t.d.querySelectorAll('#targetSettings input:not([name=thursdayTarget])')].map(input=>Number(input.value)),[20,50,20,3,5,10,10]);
    t.submit(t.d.getElementById('targetSettings'));await tick();
    assert.deepEqual([...t.state.targetWrites[0]],[20,50,20,null,3,5,10,10]);
  }finally{t.dom.window.close();}
});

test('gabungan dua angka maksimum lama dapat disimpan tanpa kehilangan capaian',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    t.state.daily[key]={date,csCode:'CS 001',numbers:Array(8).fill(99999),attendance:'Hadir'};
    t.form();assert.equal(t.d.querySelector('[name=n1]').value,'199998');
    assert.equal(t.d.getElementById('numbers').checkValidity(),true);
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.deepEqual([...t.state.daily[key].numbers],Array(8).fill(99999));
    assert.equal(t.d.querySelector('[name=n1]').value,'199998');
  }finally{t.dom.window.close();}
});

test('alamat utama tanpa kode langsung membuka laporan tanpa login',async()=>{
  const t=await setup({hasKey:false});try {
    assert.equal(t.state.connectCalls,1);assert.equal(t.d.getElementById('sessionPanel').hidden,false);
    assert.equal(t.d.querySelectorAll('#dailyRows tr').length,roster.length);
    assert.equal(t.window.location.hash,'');
    assert.equal(t.d.getElementById('loginForm'),null);
  }finally{t.dom.window.close();}
});
test('tautan lama kembali ke alamat utama dan menerima pembaruan langsung',async()=>{
  const t=await setup({hasKey:true});try {
    assert.equal(t.d.getElementById('accessPanel').hidden,true);
    assert.equal(t.window.location.hash,'');
    assert.equal(t.d.querySelectorAll('#dailyRows tr').length,roster.length);
    const date=t.state.lastQuery.date;
    t.state.daily[date+'|CS 001']={date,csCode:'CS 001',numbers:Array(8).fill(1)};
    for(const listener of [...t.state.listeners]) listener();
    assert.equal(t.d.querySelector('#dailyRows tr [data-report-status]').value,'sent');
    t.form();assert.equal(t.d.querySelector('#person').options.length,roster.length);
    t.click(t.d.querySelector('[data-page=weekly]'));
    assert.equal((new Date(t.state.lastQuery.endDate)-new Date(t.state.lastQuery.startDate))/86400000,6);
    assert.equal(t.d.querySelectorAll('#weeklyTable thead [data-date]').length,7);
    assert.equal(t.d.querySelector('details'),null);
  }finally{t.dom.window.close();}
});
test('workspace yang belum tersedia menampilkan pesan kegagalan',async()=>{
  const t=await setup({denied:true});try {
    assert.equal(t.d.getElementById('sessionPanel').hidden,true);
    assert.equal(t.d.getElementById('screen').textContent,'');
    assert.match(t.d.getElementById('accessMessage').textContent,/Laporan bersama belum tersedia/);
  }finally{t.dom.window.close();}
});
test('pesan berhasil hanya muncul setelah server mengakui simpan',async()=>{
  const t=await setup();try {
    t.form();fillNumbers(t);t.input(t.d.getElementById('formAttendance'),'Hadir');let resolve;t.state.waitSave=new Promise(done=>resolve=done);
    t.submit(t.d.getElementById('numbers'));
    assert.match(t.d.getElementById('message').textContent,/Menyimpan ke server/);
    assert.equal(t.state.writes.length,0);resolve();await tick();
    assert.match(t.d.getElementById('message').textContent,/Laporan tersimpan/);
    assert.deepEqual([...t.state.writes[0].patch.numbers],[1,2,3,0,4,5,6,7]);
    assert.equal(t.state.writes[0].patch.csCode,'CS 001');
    assert.equal(t.state.writes[0].patch.attendance,'Hadir');
    assert.equal(t.state.writes.length,1);
    assert.equal(t.d.querySelector('[name=n0]').disabled,false);
  }finally{t.dom.window.close();}
});
test('gagal simpan dan pembaruan jarak jauh mempertahankan isian',async()=>{
  const t=await setup();try {
    t.form();fillNumbers(t);selectValue(t,'formAttendance','Hadir');
    for(const listener of [...t.state.listeners]) listener();
    assert.equal(t.d.querySelector('[name=n6]').value,'7');
    t.state.failSave=true;t.submit(t.d.getElementById('numbers'));await tick();
    assert.match(t.d.getElementById('message').textContent,/Gagal menyimpan/);
    assert.equal(t.d.querySelector('[name=n6]').value,'7');
    assert.equal(t.d.querySelector('[name=n6]').disabled,false);
  }finally{t.dom.window.close();}
});
test('workspace yang dinonaktifkan membersihkan laporan dari layar',async()=>{
  const t=await setup();try {
    t.form();fillNumbers(t);
    t.state.workspaceNext({data:()=>({active:false})});
    assert.equal(t.d.getElementById('sessionPanel').hidden,true);
    assert.equal(t.d.getElementById('screen').textContent,'');
    assert.match(t.d.getElementById('accessTitle').textContent,/Laporan belum tersedia/);
  }finally{t.dom.window.close();}
});

test('target tersimpan dimuat sebelum formulir ditampilkan',async()=>{
  const t=await setup({targets:[80,50,20,20,3,5,null,10]});try {
    t.form();
    assert.match(t.d.querySelector('[name=n0]').closest('label').textContent,/Target 80/);
    t.click(t.d.querySelector('[data-page=settings]'));
    assert.equal(t.d.querySelector('[name=t0]').value,'80');
    assert.equal(t.d.querySelector('[name=t5]').value,'');
  }finally{t.dom.window.close();}
});
test('menu pengaturan menyimpan target bersama dan mengubah perhitungan rekap',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date;
    t.state.daily[date+'|CS 001']={date,csCode:'CS 001',numbers:Array(8).fill(1)};
    t.click(t.d.querySelector('[data-page=settings]'));
    for(let i=0;i<7;i++)t.input(t.d.querySelector('[name=t'+i+']'),'1');
    t.input(t.d.querySelector('[name=t5]'),'');
    t.submit(t.d.getElementById('targetSettings'));await tick();
    assert.deepEqual([...t.state.targetWrites[0]],[1,1,1,null,1,1,null,1]);
    assert.match(t.d.getElementById('message').textContent,/Target tersimpan/);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.querySelector('#dailyRows tr').children[2].textContent,'0');
    t.form();assert.match(t.d.querySelector('[name=n0]').closest('label').textContent,/Target 1/);
  }finally{t.dom.window.close();}
});
test('pengaturan menolak nol dan mempertahankan isian ketika simpan gagal',async()=>{
  const t=await setup();try {
    t.click(t.d.querySelector('[data-page=settings]'));
    t.input(t.d.querySelector('[name=t0]'),'0');
    t.submit(t.d.getElementById('targetSettings'));await tick();
    assert.equal(t.state.targetWrites.length,0);
    assert.match(t.d.getElementById('message').textContent,/bilangan bulat/);
    t.input(t.d.querySelector('[name=t0]'),'99');t.state.failTargetSave=true;
    t.submit(t.d.getElementById('targetSettings'));await tick();
    assert.equal(t.d.querySelector('[name=t0]').value,'99');
    assert.equal(t.d.querySelector('[name=t0]').disabled,false);
    assert.match(t.d.getElementById('message').textContent,/Target gagal disimpan/);
  }finally{t.dom.window.close();}
});
test('simpan target menunggu pengakuan server dan perubahan langsung sampai ke perangkat lain',async()=>{
  const t=await setup(),peer=await setup();try {
    t.click(t.d.querySelector('[data-page=settings]'));
    t.input(t.d.querySelector('[name=t0]'),'90');
    let resolve;t.state.waitTargetSave=new Promise(done=>resolve=done);
    t.submit(t.d.getElementById('targetSettings'));
    assert.equal(t.state.targetWrites.length,0);
    assert.match(t.d.getElementById('message').textContent,/Menyimpan target ke server/);
    resolve();await tick();
    peer.state.targetsNext({exists:()=>true,data:()=>({values:t.state.targets}),metadata:{fromCache:false}});
    peer.form();assert.match(peer.d.querySelector('[name=n0]').closest('label').textContent,/Target 90/);
    peer.input(peer.d.querySelector('[name=n0]'),'75');
    peer.state.targetsNext({exists:()=>true,data:()=>({values:Array(8).fill(10)}),metadata:{fromCache:false}});
    assert.equal(peer.d.querySelector('[name=n0]').value,'75');
  }finally{t.dom.window.close();peer.dom.window.close();}
});


test('semua capaian yang dikembalikan ke nol menjadi Belum Lapor pada rekap',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    t.state.daily[key]={date,csCode:'CS 001',numbers:Array(8).fill(12),attendance:'Hadir',notes:'Tetap disimpan'};
    t.form();for(let i=0;i<7;i++)t.input(t.d.querySelector('[name=n'+i+']'),'0');
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.equal(t.state.daily[key].reportStatus,'missing');
    assert.deepEqual([...t.state.daily[key].numbers],Array(8).fill(0));
    assert.equal(t.state.daily[key].attendance,'Hadir');
    assert.equal(t.state.daily[key].notes,'Tetap disimpan');
    assert.match(t.d.getElementById('message').textContent,/Status: Belum Lapor/);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.querySelector('[data-report-status]').value,'missing');
    assert.equal(t.d.querySelectorAll('.metric strong')[1].textContent,'0');
  }finally{t.dom.window.close();}
});
test('laporan lama dengan seluruh angka nol juga dianggap Belum Lapor',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date;
    t.state.daily[date+'|CS 001']={date,csCode:'CS 001',numbers:Array(8).fill(0)};
    for(const listener of [...t.state.listeners])listener();
    assert.equal(t.d.querySelector('[data-report-status]').value,'missing');
    assert.equal(t.d.querySelectorAll('.metric strong')[1].textContent,'0');
  }finally{t.dom.window.close();}
});
test('status manual memperbarui filter, ringkasan, dan riwayat tanpa menghapus capaian',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    t.state.daily[key]={date,csCode:'CS 001',numbers:Array(8).fill(7),notes:'Catatan tetap',attendance:'Hadir'};
    for(const listener of [...t.state.listeners])listener();
    assert.equal(t.d.querySelectorAll('.metric strong')[1].textContent,'1');
    const filter=t.d.getElementById('statusFilter');filter.value='sent';
    filter.dispatchEvent(new t.window.Event('change',{bubbles:true}));
    const select=t.d.querySelector('[data-report-status]');select.value='missing';
    select.dispatchEvent(new t.window.Event('change',{bubbles:true}));await tick();
    assert.equal(t.state.daily[key].reportStatus,'missing');
    assert.deepEqual([...t.state.daily[key].numbers],Array(8).fill(7));
    assert.equal(t.state.daily[key].notes,'Catatan tetap');
    assert.equal(t.d.querySelectorAll('.metric strong')[1].textContent,'0');
    assert.match(t.d.getElementById('dailyRows').textContent,/Tidak ada CS/);
    t.click(t.d.querySelector('[data-page=weekly]'));
    const status=t.d.querySelector('#weeklyTable tfoot tr [data-date=\"'+date+'\"]');
    assert.equal(status.textContent,'Belum Lapor');
  }finally{t.dom.window.close();}
});
test('status bisa diubah pada laporan kosong dan gagal simpan mengembalikan pilihan lama',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    let select=t.d.querySelector('[data-report-status]');select.value='sent';
    select.dispatchEvent(new t.window.Event('change',{bubbles:true}));await tick();
    assert.equal(t.state.daily[key].reportStatus,'sent');
    assert.equal(t.d.querySelectorAll('.metric strong')[1].textContent,'1');
    assert.equal(t.d.querySelector('#dailyRows tr').children[2].textContent,'–');
    t.state.failSave=true;select=t.d.querySelector('[data-report-status]');select.value='missing';
    select.dispatchEvent(new t.window.Event('change',{bubbles:true}));await tick();
    assert.equal(t.d.querySelector('[data-report-status]').value,'sent');
    assert.equal(t.state.daily[key].reportStatus,'sent');
    assert.match(t.d.getElementById('message').textContent,/Gagal menyimpan/);
  }finally{t.dom.window.close();}
});

function seedDmfReports(t) {
  const date=t.state.lastQuery.date;
  for(const [code,count,attendance,reportStatus] of [
    ['CS 001',2,'Hadir','sent'],['CS 029',3,'Tidak Hadir','sent'],['CS 055',5,'','sent'],['CS 002',999,'Hadir','missing']
  ]) t.state.daily[date+'|'+code]={date,csCode:code,numbers:Array(8).fill(count),attendance,reportStatus};
  for(const listener of [...t.state.listeners])listener();
}
function selectValue(t,id,value) {
  const select=t.d.getElementById(id);select.value=value;
  select.dispatchEvent(new t.window.Event('change',{bubbles:true}));
}
function attendanceMetricValues(t) {return [...t.d.querySelectorAll('#attendanceMetrics strong')].map(el=>Number(el.textContent));}
function metricValues(t) {return [...t.d.querySelectorAll('#dailyMetrics strong')].map(el=>Number(el.textContent));}

test('ringkasan gabungan menghitung capaian yang sudah lapor dan kehadiran secara terpisah',async()=>{
  const t=await setup();try {
    seedDmfReports(t);
    assert.deepEqual(metricValues(t),[roster.length,3,roster.length-3]);
    assert.equal(t.d.querySelectorAll('#reportSummary tr').length,1);
    assert.equal(t.d.querySelector('[data-absensi]'),null);
    const group=t.d.querySelector('[data-achievement-group]');
    assert.equal(group.dataset.achievementGroup,'Gabungan semua DMF');
    const row=group.querySelector('tbody tr');
    assert.equal(row.children[1].textContent,'10');
    assert.equal(row.children[2].textContent,(20*roster.length).toLocaleString('id-ID'));
    assert.equal(row.children[3].textContent,(10/(20*roster.length)).toLocaleString('id-ID',{style:'percent',maximumFractionDigits:1}));
    const lpj=group.querySelectorAll('tbody tr')[5];
    assert.equal(lpj.children[1].textContent,'10');
    assert.equal(lpj.children[2].textContent,'–');
    assert.equal(lpj.children[3].textContent,'–');
  }finally{t.dom.window.close();}
});
test('filter DMF mengubah seluruh ringkasan serta daftar CS',async()=>{
  const t=await setup();try {
    seedDmfReports(t);selectValue(t,'team','DMF 2');
    assert.deepEqual(metricValues(t),[26,1,25]);
    assert.equal(t.d.querySelectorAll('#dailyRows [data-person]').length,26);
    assert.equal(t.d.querySelector('#reportSummary tr').dataset.summaryGroup,'DMF 2');
    const group=t.d.querySelector('[data-achievement-group]');
    assert.equal(group.dataset.achievementGroup,'DMF 2');
    const row=group.querySelector('tbody tr');
    assert.equal(row.children[1].textContent,'3');
    assert.equal(row.children[2].textContent,(20*26).toLocaleString('id-ID'));
    for(const person of t.d.querySelectorAll('#dailyRows [data-person]')) assert.match(person.textContent,/DMF 2/);
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual(attendanceMetricValues(t),[26,0,26]);
    assert.equal(t.d.querySelectorAll('#attendanceRows [data-person]').length,26);
    t.click(t.d.querySelector('[data-page=daily]'));
    selectValue(t,'team','');assert.deepEqual(metricValues(t),[roster.length,3,roster.length-3]);
  }finally{t.dom.window.close();}
});
test('mode pisah memisahkan tiga DMF dan jumlahnya sama dengan gabungan',async()=>{
  const t=await setup();try {
    seedDmfReports(t);selectValue(t,'summaryMode','split');
    const reports=[...t.d.querySelectorAll('#reportSummary tr')];
    assert.deepEqual(reports.map(row=>row.dataset.summaryGroup),['DMF 1','DMF 2','DMF 3']);
    assert.deepEqual(reports.map(row=>Number(row.children[1].textContent)),[28,26,39]);
    const groups=[...t.d.querySelectorAll('[data-achievement-group]')];
    assert.deepEqual(groups.map(group=>group.dataset.achievementGroup),['DMF 1','DMF 2','DMF 3']);
    const counts=groups.map(group=>Number(group.querySelector('tbody tr').children[1].textContent));
    assert.deepEqual(counts,[2,3,5]);assert.equal(counts.reduce((sum,value)=>sum+value,0),10);
    assert.equal(t.d.querySelectorAll('#dailyRows .dmf-group').length,3);
    assert.equal(t.d.querySelectorAll('#dailyRows [data-person]').length,roster.length);
    t.click(t.d.querySelector('[data-page=attendance]'));
    const attendance=[...t.d.querySelectorAll('#attendanceSummary tr')];
    assert.deepEqual(attendance.map(row=>row.dataset.summaryGroup),['DMF 1','DMF 2','DMF 3']);
    assert.deepEqual(attendance.map(row=>Number(row.children[2].textContent)),[2,0,0]);
    assert.equal(t.d.querySelectorAll('#attendanceRows .dmf-group').length,3);
    selectValue(t,'summaryMode','combined');
    assert.equal(t.d.querySelectorAll('#attendanceSummary tr').length,1);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.querySelectorAll('[data-achievement-group]').length,1);
    assert.equal(t.d.querySelectorAll('#dailyRows .dmf-group').length,0);
  }finally{t.dom.window.close();}
});
test('edit kehadiran, status, dan target memperbarui kelompok yang dipilih',async()=>{
  const t=await setup();try {
    seedDmfReports(t);selectValue(t,'summaryMode','split');selectValue(t,'team','DMF 3');
    t.click(t.d.querySelector('[data-page=attendance]'));
    t.click(t.d.querySelector('[data-edit-attendance]'));
    selectValue(t,'formAttendance','Hadir');
    t.submit(t.d.getElementById('numbers'));await tick();
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual(attendanceMetricValues(t),[39,1,38]);
    assert.equal(t.d.getElementById('summaryMode').value,'split');
    assert.equal(t.d.getElementById('team').value,'DMF 3');
    assert.equal(t.d.querySelector('[data-achievement-group]'),null);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.querySelectorAll('[data-achievement-group]').length,1);
    let status=t.d.querySelector('[data-report-status]');status.value='missing';
    status.dispatchEvent(new t.window.Event('change',{bubbles:true}));await tick();
    assert.deepEqual(metricValues(t),[39,0,39]);
    let row=t.d.querySelector('[data-achievement-group] tbody tr');assert.equal(row.children[1].textContent,'0');
    t.state.targetsNext({exists:()=>true,data:()=>({values:Array(8).fill(10)}),metadata:{fromCache:false}});
    row=t.d.querySelector('[data-achievement-group] tbody tr');assert.equal(row.children[2].textContent,'780');
    assert.equal(t.d.getElementById('team').value,'DMF 3');
  }finally{t.dom.window.close();}
});


test('menu capaian dan kehadiran terpisah serta filter absensi tidak menyaring status laporan',async()=>{
  const t=await setup();try {
    seedDmfReports(t);
    assert.equal(t.d.querySelector('[data-page=daily]').textContent,'Capaian Laporan');
    assert.equal(t.d.querySelector('[data-page=attendance]').textContent,'Kehadiran');
    assert.equal(t.d.querySelector('#screen h1').textContent,'Capaian Laporan');
    assert.equal(t.d.querySelector('#attendanceSummary'),null);
    assert.equal(t.d.querySelector('[data-absensi]'),null);
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.equal(t.d.querySelector('#screen h1').textContent,'Kehadiran');
    assert.equal(t.d.querySelector('#achievementSummary'),null);
    assert.equal(t.d.querySelector('[data-report-status]'),null);
    assert.deepEqual(attendanceMetricValues(t),[roster.length,2,roster.length-2]);
    selectValue(t,'attendanceFilter','Hadir');
    assert.equal(t.d.querySelectorAll('#attendanceRows [data-person]').length,2);
    selectValue(t,'team','DMF 1');selectValue(t,'attendanceFilter','');
    assert.equal(t.d.querySelectorAll('#attendanceRows [data-person]').length,28);
    assert.equal(t.d.querySelector('[data-absensi]'),null);
    const edit=t.d.querySelector('[data-edit-attendance="CS 003"]');
    const code=edit.dataset.editAttendance;
    const date=t.state.lastQuery.date;
    t.click(edit);fillNumbers(t);selectValue(t,'formAttendance','Hadir');t.state.failSave=true;
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.equal(t.state.daily[date+'|'+code],undefined);
    assert.equal(t.d.getElementById('formAttendance').value,'Hadir');
    assert.equal(t.d.querySelector('[name=n0]').value,'1');
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual(attendanceMetricValues(t),[28,2,26]);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.querySelectorAll('#dailyRows [data-person]').length,28);
  }finally{t.dom.window.close();}
});
test('tanggal kehadiran mengikuti tanggal capaian saat berpindah menu',async()=>{
  const t=await setup();try {
    const date=new Date(t.state.lastQuery.date);date.setUTCDate(date.getUTCDate()-1);
    const yesterday=date.toISOString().slice(0,10);
    t.state.daily[yesterday+'|CS 001']={date:yesterday,csCode:'CS 001',numbers:Array(8).fill(1),reportStatus:'sent',attendance:'Hadir'};
    t.click(t.d.querySelector('[data-page=attendance]'));
    selectValue(t,'day',yesterday);
    assert.equal(t.state.lastQuery.date,yesterday);
    assert.deepEqual(attendanceMetricValues(t),[roster.length,1,roster.length-1]);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.equal(t.d.getElementById('day').value,yesterday);
    assert.deepEqual(metricValues(t),[roster.length,1,roster.length-1]);
  }finally{t.dom.window.close();}
});


test('memilih nama lain memuat kehadiran lama dan menyimpan capaian serta absensi dalam satu perubahan',async()=>{
  const t=await setup();try {
    seedDmfReports(t);
    const date=t.state.lastQuery.date;
    t.form();assert.equal(t.d.getElementById('formAttendance').value,'Hadir');
    selectValue(t,'person','CS 029');
    assert.equal(t.d.getElementById('formAttendance').value,'Tidak Hadir');
    assert.equal(t.d.querySelector('[name=n0]').value,'3');
    selectValue(t,'formAttendance','Hadir');t.input(t.d.querySelector('[name=n0]'),'25');
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.equal(t.state.writes.length,1);
    assert.equal(t.state.writes[0].key,date+'|CS 029');
    assert.equal(t.state.writes[0].patch.attendance,'Hadir');
    assert.equal(t.state.writes[0].patch.numbers[0],25);
    assert.equal(t.state.daily[date+'|CS 001'].numbers[0],2);
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual(attendanceMetricValues(t),[roster.length,3,roster.length-3]);
    assert.equal(t.d.querySelector('[name=attendance]'),null);
  }finally{t.dom.window.close();}
});
test('tautan ubah di form mempertahankan tanggal dan CS yang dipilih',async()=>{
  const t=await setup();try {
    seedDmfReports(t);const today=t.state.lastQuery.date;
    const date=new Date(today);date.setUTCDate(date.getUTCDate()-1);const yesterday=date.toISOString().slice(0,10);
    t.state.daily[yesterday+'|CS 029']={date:yesterday,csCode:'CS 029',numbers:Array(8).fill(42),reportStatus:'sent',attendance:'Tidak Hadir',notes:'Catatan lama'};
    t.click(t.d.querySelector('[data-page=attendance]'));selectValue(t,'day',yesterday);
    t.click(t.d.querySelector('[data-edit-attendance="CS 029"]'));
    assert.equal(t.d.getElementById('day').value,yesterday);
    assert.equal(t.d.getElementById('person').value,'CS 029');
    assert.equal(t.d.getElementById('formAttendance').value,'Tidak Hadir');
    selectValue(t,'formAttendance','Hadir');t.submit(t.d.getElementById('numbers'));await tick();
    assert.equal(t.state.daily[yesterday+'|CS 029'].attendance,'Hadir');
    assert.equal(t.state.daily[yesterday+'|CS 029'].notes,'Catatan lama');
    assert.equal(t.state.daily[today+'|CS 029'].attendance,'Tidak Hadir');
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual(attendanceMetricValues(t),[roster.length,1,roster.length-1]);
  }finally{t.dom.window.close();}
});


test('kehadiran kosong, field yang belum ada, dan laporan belum dibuat otomatis Tidak Hadir',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    t.state.daily[key]={date,csCode:'CS 001',numbers:Array(8).fill(1),attendance:''};
    t.state.daily[date+'|CS 002']={date,csCode:'CS 002',numbers:Array(8).fill(2)};
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual([...t.d.getElementById('attendanceFilter').options].map(option=>option.textContent),['Semua Status','Hadir','Tidak Hadir']);
    assert.deepEqual(attendanceMetricValues(t),[roster.length,0,roster.length]);
    for(const code of ['CS 001','CS 002','CS 003'])
      assert.equal(t.d.querySelector('#attendanceRows [data-person="'+code+'"] .pill').textContent,'Tidak Hadir');
    selectValue(t,'attendanceFilter','Tidak Hadir');
    assert.equal(t.d.querySelectorAll('#attendanceRows [data-person]').length,roster.length);
    assert.equal(t.d.getElementById('showAttendanceList').disabled,false);
    assert.equal(t.state.writes.length,0);
    selectValue(t,'summaryMode','split');
    const summary=[...t.d.querySelectorAll('#attendanceSummary tr')];
    assert.deepEqual(summary.map(row=>Number(row.children[3].textContent)),[28,26,39]);
    t.click(t.d.querySelector('[data-edit-attendance="CS 001"]'));
    const attendance=t.d.getElementById('formAttendance');
    assert.equal(attendance.value,'Tidak Hadir');
    assert.deepEqual([...attendance.options].map(option=>option.value),['Hadir','Tidak Hadir']);
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.equal(t.state.daily[key].attendance,'Tidak Hadir');
    assert.deepEqual([...t.state.daily[key].numbers],[1,2,1,0,1,1,1,1]);
  }finally{t.dom.window.close();}
});

test('perubahan ke Hadir langsung mengeluarkan nama dari kelompok otomatis Tidak Hadir',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    const name=roster.find(person=>person[0]==='CS 001')[1];
    t.click(t.d.querySelector('[data-page=attendance]'));
    selectValue(t,'attendanceFilter','Tidak Hadir');t.click(t.d.getElementById('showAttendanceList'));
    assert(t.d.getElementById('attendanceListText').value.includes(name));
    t.state.daily[key]={date,csCode:'CS 001',attendance:'Hadir'};
    for(const listener of [...t.state.listeners])listener();
    assert.deepEqual(attendanceMetricValues(t),[roster.length,1,roster.length-1]);
    assert.equal(t.d.querySelector('[data-person="CS 001"]'),null);
    assert(!t.d.getElementById('attendanceListText').value.includes(name));
    selectValue(t,'attendanceFilter','Hadir');
    assert(t.d.getElementById('attendanceListText').value.includes('Hadir (1)\n1. '+name));
    const previous=new Date(date);previous.setUTCDate(previous.getUTCDate()-1);
    selectValue(t,'day',previous.toISOString().slice(0,10));
    assert.deepEqual(attendanceMetricValues(t),[roster.length,0,roster.length]);
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});

test('list kehadiran mengikuti filter dan bisa disalin dengan fallback manual',async()=>{
  const t=await setup();try {
    seedDmfReports(t);const date=t.state.lastQuery.date;
    t.click(t.d.querySelector('[data-page=attendance]'));
    selectValue(t,'team','DMF 2');selectValue(t,'attendanceFilter','Tidak Hadir');
    const name=roster.find(person=>person[0]==='CS 029')[1];t.input(t.d.getElementById('search'),name);
    t.click(t.d.getElementById('showAttendanceList'));
    const text=t.d.getElementById('attendanceListText');
    assert.equal(t.d.getElementById('attendanceListPanel').hidden,false);
    assert(text.readOnly);
    assert(text.value.includes('LIST KEHADIRAN ZOOM'));
    assert(text.value.includes(new Intl.DateTimeFormat('id-ID',{dateStyle:'full',timeZone:'UTC'}).format(new Date(date))));
    assert(text.value.includes('Tidak Hadir (1)\n1. '+name));
    assert.doesNotMatch(text.value,/DMF/);
    assert(text.value.includes('Total: 1 | Hadir: 0 | Tidak Hadir: 1'));
    assert(!text.value.includes('CS 029'));
    let copied;const clipboard={writeText:async value=>{copied=value;}};
    Object.defineProperty(t.window.navigator,'clipboard',{value:clipboard});
    t.click(t.d.getElementById('copyAttendanceList'));await tick();assert.equal(copied,text.value);
    clipboard.writeText=async()=>{throw new Error('blocked');};
    t.click(t.d.getElementById('copyAttendanceList'));await tick();
    assert.equal(text.selectionStart,0);assert.equal(text.selectionEnd,text.value.length);
    assert.match(t.d.getElementById('attendanceCopyMessage').textContent,/Ctrl\+C/);
    assert.equal(t.state.writes.length,0);
  }finally{t.dom.window.close();}
});
test('list otomatis memasukkan semua kehadiran kosong ke kelompok Tidak Hadir tanpa DMF',async()=>{
  const t=await setup();try {
    seedDmfReports(t);t.click(t.d.querySelector('[data-page=attendance]'));selectValue(t,'summaryMode','split');
    t.click(t.d.getElementById('showAttendanceList'));
    let value=t.d.getElementById('attendanceListText').value;
    assert.doesNotMatch(value,/DMF/);
    assert(value.includes('Hadir (2)\n1. '));
    assert(value.includes('Tidak Hadir ('+(roster.length-2)+')\n1. '));
    const name=roster.find(person=>person[0]==='CS 055')[1];
    assert(value.includes(name));
    assert(value.includes('Total: '+roster.length+' | Hadir: 2 | Tidak Hadir: '+(roster.length-2)));
    selectValue(t,'attendanceFilter','Hadir');value=t.d.getElementById('attendanceListText').value;
    assert(value.includes('Total: 2 | Hadir: 2 | Tidak Hadir: 0'));
    assert(!value.includes(name));
    assert.equal(t.state.writes.length,0);
    assert.equal(t.d.getElementById('downloadAttendance'),null);
  }finally{t.dom.window.close();}
});
test('Tidak Hadir tanpa capaian lolos validasi browser dan disimpan sebagai absensi saja',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date;t.form();
    const form=t.d.getElementById('numbers');
    assert.equal(form.checkValidity(),true);
    assert.equal(t.d.getElementById('formAttendance').value,'Tidak Hadir');
    selectValue(t,'formAttendance','Tidak Hadir');
    assert.equal(form.checkValidity(),true);
    assert.equal(form.querySelector('[type=submit]').textContent,'Simpan Tidak Hadir');
    t.submit(form);await tick();
    assert.equal(t.state.writes.length,1);
    const record=t.state.daily[date+'|CS 001'];
    assert.equal(record.attendance,'Tidak Hadir');
    assert.equal(record.numbers,undefined);assert.equal(record.reportStatus,undefined);
    t.click(t.d.querySelector('[data-page=attendance]'));
    assert.deepEqual(attendanceMetricValues(t),[roster.length,0,roster.length]);
    t.click(t.d.querySelector('[data-page=daily]'));
    assert.deepEqual(metricValues(t),[roster.length,0,roster.length]);
  }finally{t.dom.window.close();}
});
test('simpan Tidak Hadir saja mempertahankan capaian, status manual, dan catatan lama',async()=>{
  const t=await setup();try {
    const date=t.state.lastQuery.date,key=date+'|CS 001';
    t.state.daily[key]={date,csCode:'CS 001',numbers:Array(8).fill(20),reportStatus:'missing',attendance:'Hadir',notes:'Catatan lama'};
    t.form();selectValue(t,'formAttendance','Tidak Hadir');
    for(let i=0;i<7;i++)t.input(t.d.querySelector('[name=n'+i+']'),'');
    assert.equal(t.d.getElementById('numbers').checkValidity(),true);
    t.submit(t.d.getElementById('numbers'));await tick();
    assert.deepEqual([...t.state.daily[key].numbers],Array(8).fill(20));
    assert.equal(t.state.daily[key].reportStatus,'missing');
    assert.equal(t.state.daily[key].notes,'Catatan lama');
    assert.equal(t.state.daily[key].attendance,'Tidak Hadir');
    assert.equal(Object.hasOwn(t.state.writes[0].patch,'numbers'),false);
  }finally{t.dom.window.close();}
});
test('capaian sebagian ditolak dan memilih Hadir kembali mewajibkan semua angka',async()=>{
  const t=await setup();try {
    t.form();selectValue(t,'formAttendance','Tidak Hadir');
    t.input(t.d.querySelector('[name=n0]'),'10');
    t.submit(t.d.getElementById('numbers'));await tick();assert.equal(t.state.writes.length,0);
    assert.match(t.d.getElementById('message').textContent,/Isi seluruh capaian/);
    selectValue(t,'formAttendance','Hadir');
    assert.equal(t.d.getElementById('numbers').checkValidity(),false);
    assert([...t.d.querySelectorAll('#numbers input[type=number]')].every(input=>input.required));
  }finally{t.dom.window.close();}
});
test('nama CS kapital dan RND tidak muncul di daftar atau pilihan nama',async()=>{
  const t=await setup();try {
    t.state.workspaceNext({data:()=>({active:false})});
    t.state.workspaceNext({data:()=>({active:true,roster:[
      {code:'CS 001',name:'ani kurniasih',team:'DMF 1'},
      {code:'CS 076',name:'rNd',team:'DMF 3'},
      {code:'CS 066',name:'malika',team:'DMF 3'}
    ]})});
    assert.deepEqual([...t.d.querySelectorAll('#dailyRows strong')].map(el=>el.textContent),['ANI KURNIASIH','MALIKA']);
    t.form();assert.equal(t.d.getElementById('person').options.length,2);
    assert([...t.d.getElementById('person').options].every(option=>!option.textContent.includes('RND')));
    assert([...t.d.getElementById('person').options].some(option=>option.textContent.includes('MALIKA')));
  }finally{t.dom.window.close();}
});
