'use strict';

const activities = [
  ['Ajakan Grup Sedekah Shubuh', 20],
  ['Tanya Kabar & Follow-up Potensial', 50],
  ['Interaksi Dengan Seluruh Dn&Cdn', 20],
  ['Buat Status', 3],
  ['MSD (Make Sure Donatur)', 5],
  ['Kirim LPJ', null],
  ['Janji Transfer', 10]
];
// Keep the original eight storage slots so existing reports and clients remain compatible.
// The combined activity reads slots 1 + 3; every other activity keeps its original slot.
const activitySlots = [[0],[1,3],[2],[4],[5],[6],[7]];
function storedValues(values, spare = null) {
  const stored = Array(8).fill(spare);
  activitySlots.forEach(([slot],i) => { stored[slot] = values[i]; });
  return stored;
}
function activityCount(record, i) {
  return record?.numbers ? activitySlots[i].reduce((sum,slot) => sum + (record.numbers[slot] ?? 0),0) : undefined;
}
function storedNumbers(values) {
  const stored = storedValues(values,0);
  // Preserve the full sum even for legacy reports with two maximum-sized counts.
  stored[1] = Math.min(values[1],99999);
  stored[3] = Math.max(0,values[1]-99999);
  return stored;
}
const defaultTargets = storedValues(activities.map(([,target]) => target));
const validTargets = values => Array.isArray(values) && values.length === 8
  && values.every(value => value === null || (Number.isInteger(value) && value >= 1 && value <= 99999));
let configuredTargets=defaultTargets.slice(), targetDays={}, thursdayTarget=300;
function applyTargets(values) { configuredTargets=values.slice();activities.forEach((activity,i) => { activity[1] = values[activitySlots[i][0]]; }); }
function targetsOn(date) {
  if (targetDays[date]) return targetDays[date];
  const values=configuredTargets.slice();
  if (new Date(date).getUTCDay()===4) values[1]=thursdayTarget;
  return values;
}
const targetOn=(date,i)=>targetsOn(date)[activitySlots[i][0]];
let targetsStop, targetDaysStop, targetsReady = false, targetDaysReady=false;
let roster = [];
let cloud, accessKey, workspaceStop, accessEnabled = false;
let stops = [], scopeVersion = 0, scopeReady = false, saving = false, dirty = false;
const reportChoices = [['missing', 'Belum Lapor'], ['sent', 'Sudah Lapor']];
const isReported = record => record?.reportStatus
  ? record.reportStatus === 'sent'
  : !!record?.numbers?.some(number => number > 0);
const attendanceChoices = [['Hadir', 'Hadir'], ['Tidak Hadir', 'Tidak Hadir']];
// Unfilled attendance, including dates without a saved report, defaults to absent.
const attendanceStatus = record => record?.attendance === 'Hadir' ? 'Hadir' : 'Tidak Hadir';
const byId = id => document.getElementById(id);
const screen = byId('screen');
const detail = byId('detail');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const jakartaDate = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
let today = jakartaDate();
const dateText = new Intl.DateTimeFormat('id-ID',{dateStyle:'full',timeZone:'UTC'});
const dailyKey = (date, code) => date + '|' + code;
const weekStart = date => {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0,10);
};
const shiftDate = (date, offset) => {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0,10);
};
let data = {daily:{}, weekly:{}, performance:{}};
let page = 'daily', day = today;
let rangeStart = weekStart(today), rangeEnd = shiftDate(rangeStart,6), automaticWeek = true;
const rangeDays = (start,end) => Array.from({length:Math.round((new Date(end)-new Date(start))/86400000)+1},(_,i)=>shiftDate(start,i));
let selected = 'CS 001';
const dmfTeams = ['DMF 1', 'DMF 2', 'DMF 3'];
let team = '', search = '', statusFilter = '', summaryMode = 'combined', attendanceFilter = '';
let attendanceListOpen = false;
let overallTeam='', overallMode='combined', overallWeek='';
let selectedChartDate = null;
function reportMessage(text, error = false, target = byId('message')) {
  target.textContent = text;
  target.classList.toggle('error', error);
}
async function save(section, key, patch, target = byId('message')) {
  if (!scopeReady || saving || !accessEnabled) return false;
  if (!navigator.onLine) {
    reportMessage('Sambungkan internet sebelum menyimpan. Isian Anda tetap ada di formulir.', true, target);
    return false;
  }
  const [date, csCode] = key.split('|');
  const token = scopeVersion;
  saving = true;
  setBusy(true);
  reportMessage('Menyimpan ke server…', false, target);
  try {
    const lockedTargets=await cloud.saveRecord(section, key, { ...patch, date, csCode });
    if (token !== scopeVersion) return false;
    if (section==='daily' && validTargets(lockedTargets)) targetDays[date]=Array.from(lockedTargets);
    data[section][key] = { ...data[section][key], ...patch, date, csCode };
    dirty = false;
    return true;
  } catch (error) {
    reportMessage('Gagal menyimpan. ' + friendlyError(error) + ' Isian Anda belum dihapus.', true, target);
    return false;
  } finally {
    saving = false;
    setBusy(false);
  }
}
function setBusy(value) {
  document.querySelectorAll('#sessionPanel button, #sessionPanel input, #sessionPanel select, #sessionPanel textarea, #detail button, #detail textarea')
    .forEach(element => element.disabled = value);
}
function options(items, current) {
  return items.map(([value, label]) =>
    '<option value="' + escapeHtml(value) + '"' + (value === current ? ' selected' : '') + '>' +
    escapeHtml(label) + '</option>').join('');
}
function personOptions() {
  return options(roster.map(([code,name,team]) => [code, name + ' · ' + team]), selected);
}
function dateInput(id, label, value) {
  return '<label>' + label + '<input type="date" id="' + id + '" value="' + value +
    '" max="' + today + '" required></label>';
}
function onDateChange(id, action) {
  byId(id).onchange = event => {
    if (event.target.validity.valid) action(event.target.value);
  };
}
function activityTable(record) {
  return '<div class="scroll"><table><thead><tr><th>Aktivitas</th><th>Target</th><th>Capaian</th><th>Persentase</th></tr></thead><tbody>' +
    activities.map(([name],i) => {
      const target=targetOn(record?.date ?? day,i);
      const count = activityCount(record,i);
      const percent = count !== undefined ? summaryPercent(count,target) : '–';
      return '<tr><td>' + name + '</td><td>' + (target ?? '–') + '</td><td>' +
        (count ?? '–') + '</td><td>' + percent + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function summaryFor(members) {
  const records = members.map(([code]) => data.daily[dailyKey(day,code)]);
  const sent = records.filter(isReported).length;
  const present = records.filter(record => attendanceStatus(record) === 'Hadir').length;
  const absent = records.length - present;
  const totals = activities.map((_,i) => records.reduce((sum,record) =>
    sum + (isReported(record) ? (activityCount(record,i) ?? 0) : 0), 0));
  return {total:members.length, sent, missing:members.length-sent, present, absent, totals};
}
function summaryPercent(value, total) {
  return total ? Math.min(1,Math.max(0,value / total)).toLocaleString('id-ID',{style:'percent',maximumFractionDigits:1}) : '–';
}
// Graphs and rankings share this score: each targeted activity has equal weight,
// each activity is capped at 100%, missing reports count as zero, future days are excluded.
function performanceSeries(code, days, records) {
  const points=days.map(date=>{
    const targeted=activities.map((_,i)=>({i,target:targetOn(date,i)})).filter(({target})=>target!==null);
    const record=records[dailyKey(date,code)];
    const reported=!!record?.numbers && isReported(record);
    const score=date>today || !targeted.length ? null : !reported ? 0 :
      targeted.reduce((sum,{i,target})=>sum+Math.min(1,(activityCount(record,i) ?? 0)/target),0)/targeted.length;
    return {date,score,reported:date<=today && reported};
  });
  const elapsed=points.filter(point=>point.score!==null);
  const average=elapsed.length ? elapsed.reduce((sum,point)=>sum+point.score,0)/elapsed.length : null;
  const change=elapsed.length>1 ? elapsed.at(-1).score-elapsed[0].score : null;
  return {points,average,change,reportedDays:elapsed.filter(point=>point.reported).length};
}
function trend(change) {
  if (change===null) return {kind:'neutral',text:'Belum ada pembanding'};
  const value=Math.abs(change*100).toLocaleString('id-ID',{maximumFractionDigits:1});
  return Math.abs(change)<1e-9 ? {kind:'neutral',text:'Tetap · 0 pp'} :
    {kind:change>0 ? 'up' : 'down',text:(change>0 ? '↑ Naik ' : '↓ Turun ')+value+' pp'};
}
function sparkline(points) {
  const valid=points.filter(point=>point.score!==null);
  const coordinates=valid.map((point,i)=>[8+i*116/Math.max(1,valid.length-1),36-point.score*28]);
  return '<svg class="sparkline" viewBox="0 0 132 44" aria-hidden="true">'+
    coordinates.slice(1).map(([x,y],i)=>'<line x1="'+coordinates[i][0]+'" y1="'+coordinates[i][1]+'" x2="'+x+'" y2="'+y+'" class="trend-line '+
      (valid[i+1].score>valid[i].score ? 'up' : valid[i+1].score<valid[i].score ? 'down' : 'neutral')+'"/>').join('')+
    coordinates.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="2.5" fill="currentColor"/>').join('')+'</svg>';
}
function fillLeaders() {
  const start=weekStart(day), days=rangeDays(start,day);
  const dateLabel=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  byId('leaders').innerHTML=summaryGroups().map(group=>{
    const leaders=group.members.map(([code,name,dmf])=>({code,name,dmf,...performanceSeries(code,days,data.performance)}))
      .filter(person=>person.average!==null && person.reportedDays>0)
      .sort((a,b)=>Math.round((b.average-a.average)*1e9) || b.reportedDays-a.reportedDays ||
        Math.round(((b.change ?? 0)-(a.change ?? 0))*1e9) || a.name.localeCompare(b.name,'id-ID') || a.code.localeCompare(b.code))
      .slice(0,5);
    return '<section class="card leader-card" data-leader-group="'+escapeHtml(group.label)+'"><h2>5 CS Terbaik · '+escapeHtml(group.label)+'</h2>'+
      '<p class="leader-period">'+dateLabel.format(new Date(start))+' – '+dateLabel.format(new Date(day))+' · berdasarkan grafik pencapaian target</p>'+
      (leaders.length ? '<div class="scroll"><table class="leader-table"><thead><tr><th>Peringkat</th><th>Nama CS</th><th>Rata-rata skor</th><th>Perubahan</th><th>Tren periode</th><th></th></tr></thead><tbody>'+
        leaders.map((person,i)=>{
          const movement=trend(person.change);
          return '<tr data-leader="'+person.code+'"><td><span class="rank-badge">'+(i+1)+'</span></td><td><strong>'+escapeHtml(person.name)+'</strong><br><small>'+escapeHtml(person.dmf)+'</small></td>'+
            '<td class="leader-score">'+summaryPercent(person.average,1)+'</td><td><span class="trend-text '+movement.kind+'">'+movement.text+'</span></td><td>'+sparkline(person.points)+'</td>'+
            '<td><button type="button" data-leader-chart="'+person.code+'">Lihat grafik</button></td></tr>';
        }).join('')+'</tbody></table></div>' : '<p class="empty">'+
        (activities.some(([,target])=>target!==null) ? 'Belum ada laporan capaian untuk menentukan peringkat pada periode ini.' : 'Atur target aktivitas terlebih dahulu untuk menghitung skor.')+'</p>')+
      '<p class="scoring-note">Urutan berdasarkan rata-rata skor sejak Senin sampai tanggal laporan. Jika sama: jumlah hari lapor, kenaikan skor, lalu nama. Filter nama dan status hanya berlaku pada daftar CS.</p></section>';
  }).join('');
  byId('leaders').querySelectorAll('[data-leader-chart]').forEach(button=>button.onclick=()=>{
    selected=button.dataset.leaderChart;rangeStart=start;rangeEnd=day;automaticWeek=false;selectedChartDate=null;navigate('weekly');
  });
}
function weeklyChart(days) {
  const series=performanceSeries(selected,days,data.daily);
  const person=roster.find(([code])=>code===selected);
  const movement=trend(series.change);
  const available=series.points.filter(point=>point.score!==null);
  const heading='<section id="weeklyGrowth" class="card growth-card"><div class="growth-heading"><div><h2>Grafik Pertumbuhan & Penurunan</h2><p>'+escapeHtml(person?.[1])+'</p></div>'+
    '<span class="trend-text '+movement.kind+'">'+movement.text+'</span></div>';
  if (series.average===null || !series.reportedDays) return heading+'<p class="empty">'+
    (series.average===null ? 'Atur target aktivitas terlebih dahulu untuk menampilkan grafik.' : 'Belum ada laporan capaian pada rentang ini. Grafik akan muncul setelah ada laporan.')+'</p></section>';
  const width=Math.max(760,days.length*34), height=285, left=58, right=30, top=24, bottom=54;
  const x=i=>days.length===1 ? width/2 : left+i*(width-left-right)/(days.length-1);
  const y=score=>top+(1-score)*(height-top-bottom);
  const labelDate=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',timeZone:'UTC'});
  const ticks=[0,.25,.5,.75,1];
  const labelEvery=Math.max(1,Math.ceil(days.length/8));
  const current=available.find(point=>point.date===selectedChartDate) ?? available.at(-1);
  const coordinates=available.map(point=>[x(days.indexOf(point.date)),y(point.score)]);
  return heading+'<div class="growth-metrics"><div><small>Rata-rata skor periode</small><strong id="growthAverage">'+summaryPercent(series.average,1)+'</strong></div>'+
    '<div><small>Skor tanggal terakhir</small><strong>'+summaryPercent(available.at(-1).score,1)+'</strong></div><div><small>Hari sudah lapor</small><strong>'+series.reportedDays+' / '+available.length+'</strong></div></div>'+
    '<div class="chart-scroll" tabindex="0" role="region" aria-label="Grafik pencapaian harian"><svg id="growthChart" class="growth-chart" viewBox="0 0 '+width+' '+height+'" style="min-width:'+Math.max(620,days.length*24)+'px" role="group" aria-label="Grafik skor harian '+escapeHtml(person?.[1])+'">'+
    '<title>Skor pencapaian target setiap tanggal</title><desc>Skor 0 sampai 100 persen. Pilih titik untuk melihat skor dan perubahan harian.</desc>'+
    ticks.map(tick=>'<line class="chart-grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+y(tick)+'" y2="'+y(tick)+'"/><text class="chart-label" x="'+(left-10)+'" y="'+(y(tick)+4)+'" text-anchor="end">'+(tick*100)+'%</text>').join('')+
    days.map((date,i)=>i%labelEvery===0 || i===days.length-1 ? '<text class="chart-label" x="'+x(i)+'" y="'+(height-25)+'" text-anchor="middle">'+labelDate.format(new Date(date))+'</text>' : '').join('')+
    (coordinates.length>1 ? '<polygon class="chart-area" points="'+coordinates[0][0]+','+y(0)+' '+coordinates.map(point=>point.join(',')).join(' ')+' '+coordinates.at(-1)[0]+','+y(0)+'"/>' : '')+
    coordinates.slice(1).map(([endX,endY],i)=>'<line class="trend-line '+(available[i+1].score>available[i].score ? 'up' : available[i+1].score<available[i].score ? 'down' : 'neutral')+'" x1="'+coordinates[i][0]+'" y1="'+coordinates[i][1]+'" x2="'+endX+'" y2="'+endY+'"/>').join('')+
    available.map((point,i)=>'<g class="chart-point'+(point.reported ? '' : ' unreported')+'" tabindex="0" role="button" data-chart-index="'+i+'" data-score="'+point.score+'" aria-label="'+escapeHtml(dateText.format(new Date(point.date)))+': '+summaryPercent(point.score,1)+(point.reported ? '' : ', belum lapor')+'" aria-pressed="'+(point.date===current.date)+'">'+
      '<title>'+labelDate.format(new Date(point.date))+' · '+summaryPercent(point.score,1)+(point.reported ? '' : ' · Belum lapor')+'</title><circle class="chart-hit" cx="'+coordinates[i][0]+'" cy="'+coordinates[i][1]+'" r="13"/><circle class="chart-dot" cx="'+coordinates[i][0]+'" cy="'+coordinates[i][1]+'" r="5"/></g>').join('')+
    '</svg></div><p id="chartPointDetail" class="chart-detail" role="status" aria-live="polite"></p>'+
    '<p class="chart-legend"><span class="up">● Naik</span><span class="down">● Turun</span><span class="neutral">● Tetap</span><span>○ Belum lapor</span></p>'+
    '<p class="scoring-note">Skor harian = rata-rata pencapaian tiap aktivitas bertarget, masing-masing maksimal 100%. Belum lapor dihitung 0%; tanggal mendatang tidak dihitung. Aktivitas tanpa target tidak masuk skor. Perubahan membandingkan tanggal pertama dan terakhir yang sudah tiba; pp = poin persentase. Pilih titik untuk rincian harian. Geser grafik ke samping di HP.</p></section>';
}
function bindWeeklyChart(days) {
  const chart=byId('growthChart');
  if (!chart) return;
  const points=performanceSeries(selected,days,data.daily).points.filter(point=>point.score!==null);
  const show=index=>{
    const point=points[index];
    selectedChartDate=point.date;
    const movement=trend(index>0 ? point.score-points[index-1].score : null);
    byId('chartPointDetail').textContent=dateText.format(new Date(point.date))+' · Skor '+summaryPercent(point.score,1)+' · '+
      (point.reported ? 'Sudah lapor' : 'Belum lapor')+' · '+movement.text+(index>0 ? ' dari hari sebelumnya' : '');
    chart.querySelectorAll('[data-chart-index]').forEach(element=>element.setAttribute('aria-pressed',String(Number(element.dataset.chartIndex)===index)));
  };
  chart.querySelectorAll('[data-chart-index]').forEach(point=>{
    const select=()=>show(Number(point.dataset.chartIndex));
    point.onclick=select;point.onfocus=select;
    point.onkeydown=event=>{if (event.key==='Enter' || event.key===' ') {event.preventDefault();select();}};
  });
  const selectedIndex=points.findIndex(point=>point.date===selectedChartDate);
  show(selectedIndex<0 ? points.length-1 : selectedIndex);
}
function selectedMembers() { return roster.filter(([, ,dmf]) => !team || dmf === team); }
function summaryGroups() {
  const members = selectedMembers();
  return summaryMode === 'split'
    ? dmfTeams.filter(dmf => !team || dmf === team).map(dmf => ({label:dmf, members:members.filter(([, ,group]) => group === dmf)}))
    : [{label:team || 'Gabungan semua DMF', members}];
}
function fillDailySummary() {
  const members = selectedMembers();
  const total = summaryFor(members);
  byId('summaryTitle').textContent = 'Ringkasan · ' + (team || 'Semua DMF');
  const counters = [['Total CS',total.total],['Sudah lapor',total.sent],['Belum lapor',total.missing]];
  byId('dailyMetrics').innerHTML = counters.map(([label,count]) =>
    '<div class="metric"><strong>'+count+'</strong>'+label+'</div>').join('');
  const groups = summaryGroups();
  byId('reportSummary').innerHTML = groups.map(group => {
    const stats = summaryFor(group.members);
    return '<tr data-summary-group="'+escapeHtml(group.label)+'"><th scope="row">'+escapeHtml(group.label)+'</th>' +
      [stats.total,stats.sent,stats.missing,summaryPercent(stats.sent,stats.total)]
        .map(value=>'<td>'+value+'</td>').join('')+'</tr>';
  }).join('');
  byId('achievementSummary').innerHTML = groups.map(group => {
    const stats = summaryFor(group.members);
    return '<section class="card" data-achievement-group="'+escapeHtml(group.label)+'"><h2>Capaian · '+escapeHtml(group.label)+'</h2>' +
      '<div class="scroll"><table><thead><tr><th>Aktivitas</th><th>Capaian laporan</th><th>Target seluruh CS</th><th>Persentase</th></tr></thead><tbody>' +
      activities.map(([name],i) => {
        const target=targetOn(day,i);
        const goal = target === null ? null : target * stats.total;
        return '<tr><td>'+name+'</td><td>'+stats.totals[i].toLocaleString('id-ID')+'</td><td>'+
          (goal === null ? '–' : goal.toLocaleString('id-ID'))+'</td><td>'+
          (goal === null ? '–' : summaryPercent(stats.totals[i],goal))+'</td></tr>';
      }).join('')+'</tbody></table></div></section>';
  }).join('');
  fillLeaders();
}
function dailyPage() {
  screen.innerHTML = '<h1>Capaian Laporan</h1><div class="toolbar">' + dateInput('day','Tanggal laporan',day) +
    '<label>DMF<select id="team">' + options([['','Semua DMF'],...dmfTeams.map(dmf=>[dmf,dmf])],team) + '</select></label>' +
    '<label>Tampilan<select id="summaryMode">'+options([['combined','Gabungan'],['split','Pisah per DMF']],summaryMode)+'</select></label>' +
    '<label>Cari CS<input type="search" id="search" value="' + escapeHtml(search) + '" placeholder="Nama CS"></label>' +
    '<label>Status laporan<select id="statusFilter">' + options([['','Semua status'],['sent','Sudah Lapor'],['missing','Belum Lapor']],statusFilter) +
    '</select></label></div><h2 id="summaryTitle"></h2><div id="dailyMetrics" class="metrics"></div><div id="leaders" class="summary-sections"></div>' +
    '<div class="summary-sections"><section class="card"><h2>Status Laporan</h2><div class="scroll"><table><thead><tr>' +
    '<th>DMF</th><th>Total CS</th><th>Sudah Lapor</th><th>Belum Lapor</th><th>% Laporan</th>' +
    '</tr></thead><tbody id="reportSummary"></tbody></table></div></section><div id="achievementSummary" class="summary-sections"></div></div>' +
    '<h2>Daftar CS</h2><div class="card scroll"><table><thead><tr><th>Nama CS</th><th>Status laporan</th><th>Di bawah target</th><th></th></tr></thead><tbody id="dailyRows"></tbody></table></div>';
  onDateChange('day', value => { day = value; startScope(); });
  byId('team').onchange = event => { team = event.target.value; fillDailySummary(); fillDailyRows(); };
  byId('summaryMode').onchange = event => { summaryMode = event.target.value; fillDailySummary(); fillDailyRows(); };
  byId('search').oninput = event => { search = event.target.value; fillDailyRows(); };
  byId('statusFilter').onchange = event => { statusFilter = event.target.value; fillDailyRows(); };
  fillDailySummary();
  fillDailyRows();
}
function fillDailyRows() {
  const body = byId('dailyRows');
  const people = selectedMembers().filter(([code,name]) => {
    const sent = isReported(data.daily[dailyKey(day,code)]);
    return name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (!statusFilter || sent === (statusFilter === 'sent'));
  });
  const personRow = ([code,name,dmf]) => {
    const record = data.daily[dailyKey(day,code)];
    const sent = isReported(record);
    const below = sent && record?.numbers ? activities.filter((_,i)=>targetOn(day,i)!==null && activityCount(record,i)<targetOn(day,i)).length : '–';
    return '<tr data-person="'+code+'"><td><strong>' + escapeHtml(name) + '</strong><br><small>' + escapeHtml(dmf) +
      '</small></td><td><select class="pill ' + (sent ? '' : 'pending') + '" aria-label="Status laporan ' + escapeHtml(name) + '" data-report-status="' + code + '">' +
      options(reportChoices, sent ? 'sent' : 'missing') + '</select></td><td>' + below + '</td><td><button type="button" data-open="' + code + '">Buka laporan</button></td></tr>';
  };
  body.innerHTML = (summaryMode === 'split'
    ? dmfTeams.map(dmf => {
      const group = people.filter(([, ,value])=>value === dmf);
      return group.length ? '<tr class="dmf-group"><th colspan="4" scope="rowgroup">'+dmf+'</th></tr>'+group.map(personRow).join('') : '';
    }).join('')
    : people.map(personRow).join('')) || '<tr><td colspan="4">Tidak ada CS yang cocok dengan filter.</td></tr>';
  body.querySelectorAll('[data-open]').forEach(button => button.onclick = () => openDaily(button.dataset.open));
  body.querySelectorAll('[data-report-status]').forEach(select => select.onchange = async () => {
    if (await save('daily',dailyKey(day,select.dataset.reportStatus),{reportStatus:select.value})) {
      dailyPage(); reportMessage('Status laporan tersimpan.');
    } else fillDailyRows();
  });

}
function fillAttendanceSummary() {
  const total = summaryFor(selectedMembers());
  byId('summaryTitle').textContent = 'Ringkasan · ' + (team || 'Semua DMF');
  const counters = [['Total CS',total.total],['Hadir',total.present],['Tidak Hadir',total.absent]];
  byId('attendanceMetrics').innerHTML = counters.map(([label,count]) =>
    '<div class="metric"><strong>'+count+'</strong>'+label+'</div>').join('');
  byId('attendanceSummary').innerHTML = summaryGroups().map(group => {
    const stats = summaryFor(group.members);
    return '<tr data-summary-group="'+escapeHtml(group.label)+'"><th scope="row">'+escapeHtml(group.label)+'</th>' +
      [stats.total,stats.present,stats.absent,summaryPercent(stats.present,stats.total)]
        .map(value=>'<td>'+value+'</td>').join('')+'</tr>';
  }).join('');
}
function attendancePage() {
  screen.innerHTML = '<h1>Kehadiran</h1><div class="toolbar">'+dateInput('day','Tanggal kehadiran',day)+
    '<label>DMF<select id="team">'+options([['','Semua DMF'],...dmfTeams.map(dmf=>[dmf,dmf])],team)+'</select></label>'+
    '<label>Tampilan<select id="summaryMode">'+options([['combined','Gabungan'],['split','Pisah per DMF']],summaryMode)+'</select></label>'+
    '<label>Cari CS<input type="search" id="search" value="'+escapeHtml(search)+'" placeholder="Nama CS"></label>'+
    '<label>Status kehadiran<select id="attendanceFilter">'+options([['','Semua Status'],...attendanceChoices],attendanceFilter)+'</select></label><button type="button" id="showAttendanceList" class="primary">List Kehadiran</button>'+
    '</div><section id="attendanceListPanel" class="card stack" hidden><h2>List Kehadiran</h2>'+
    '<textarea id="attendanceListText" rows="14" readonly aria-label="List kehadiran untuk disalin"></textarea>'+
    '<div class="actions"><button id="copyAttendanceList" type="button" class="primary">Salin List</button><button id="closeAttendanceList" type="button">Tutup</button></div>'+
    '<p id="attendanceCopyMessage" class="notice" role="status"></p></section>'+
    '<h2 id="summaryTitle"></h2><div id="attendanceMetrics" class="metrics"></div>'+
    '<section class="card summary-sections"><h2>Ringkasan Kehadiran</h2><div class="scroll"><table><thead><tr>'+
    '<th>DMF</th><th>Total CS</th><th>Hadir</th><th>Tidak Hadir</th><th>% Kehadiran</th>'+
    '</tr></thead><tbody id="attendanceSummary"></tbody></table></div></section>'+
    '<h2>Daftar Kehadiran</h2><div class="card scroll"><table><thead><tr><th>Nama CS</th><th>Kehadiran Zoom</th><th></th></tr></thead><tbody id="attendanceRows"></tbody></table></div>';
  onDateChange('day', value => { day=value; startScope(); });
  byId('team').onchange = event => { team=event.target.value; fillAttendanceSummary(); fillAttendanceRows(); };
  byId('summaryMode').onchange = event => { summaryMode=event.target.value; fillAttendanceSummary(); fillAttendanceRows(); };
  byId('search').oninput = event => { search=event.target.value; fillAttendanceRows(); };
  byId('attendanceFilter').onchange = event => { attendanceFilter=event.target.value; fillAttendanceRows(); };
  byId('showAttendanceList').onclick = () => {
    attendanceListOpen = true;
    fillAttendanceList();
    byId('attendanceListText').focus();
    byId('attendanceListText').select();
  };
  byId('closeAttendanceList').onclick = () => { attendanceListOpen = false; fillAttendanceList(); };
  byId('copyAttendanceList').onclick = copyAttendanceList;
  fillAttendanceSummary();
  fillAttendanceRows();
}
function attendancePeople() {
  const people=selectedMembers().filter(([code,name]) => {
    const attendance=attendanceStatus(data.daily[dailyKey(day,code)]);
    return name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (!attendanceFilter || attendance===attendanceFilter);
  });
  return summaryMode==='split' ? dmfTeams.flatMap(dmf=>people.filter(([, ,group])=>group===dmf)) : people;
}
function attendanceListText() {
  const people=attendancePeople();
  const lines=['LIST KEHADIRAN ZOOM',dateText.format(new Date(day)),''];
  for (const [status] of attendanceChoices) {
    const members=people.filter(([code])=>attendanceStatus(data.daily[dailyKey(day,code)])===status);
    lines.push(status+' ('+members.length+')',
      ...(members.length ? members.map(([,name],i)=>(i+1)+'. '+name) : ['–']),'');
  }
  const present=people.filter(([code])=>attendanceStatus(data.daily[dailyKey(day,code)])==='Hadir').length;
  const absent=people.length-present;
  lines.push('Total: '+(present+absent)+' | Hadir: '+present+' | Tidak Hadir: '+absent);
  return lines.join('\n');
}
function fillAttendanceList() {
  byId('attendanceListPanel').hidden=!attendanceListOpen;
  byId('attendanceListText').value=attendanceListText();
  byId('attendanceCopyMessage').textContent='';
}
async function copyAttendanceList() {
  const text=byId('attendanceListText');
  const message=byId('attendanceCopyMessage');
  if (!text || !message) return;
  try {
    await navigator.clipboard.writeText(text.value);
    if (message.isConnected) reportMessage('List kehadiran sudah disalin.',false,message);
  } catch {
    if (!text.isConnected) return;
    text.focus();text.select();
    reportMessage('Teks sudah dipilih. Tekan Ctrl+C atau ⌘C untuk menyalin.',false,message);
  }
}
function fillAttendanceRows() {
  const body=byId('attendanceRows');
  const people=attendancePeople();
  byId('showAttendanceList').disabled=!people.length;
  fillAttendanceList();
  const personRow=([code,name,dmf]) => {
    const attendance=attendanceStatus(data.daily[dailyKey(day,code)]);
    return '<tr data-person="'+code+'"><td><strong>'+escapeHtml(name)+'</strong><br><small>'+escapeHtml(dmf)+
      '</small></td><td><span class="pill '+(attendance==='Hadir' ? '' : 'pending')+'">'+
      escapeHtml(attendance)+'</span></td><td><button type="button" data-edit-attendance="'+code+'">Ubah di form</button></td></tr>';
  };
  body.innerHTML=(summaryMode==='split' ? dmfTeams.map(dmf => {
    const group=people.filter(([, ,value])=>value===dmf);
    return group.length ? '<tr class="dmf-group"><th colspan="3" scope="rowgroup">'+dmf+'</th></tr>'+group.map(personRow).join('') : '';
  }).join('') : people.map(personRow).join('')) || '<tr><td colspan="3">Tidak ada CS yang cocok dengan filter.</td></tr>';
  body.querySelectorAll('[data-edit-attendance]').forEach(button => button.onclick=() => {
    selected=button.dataset.editAttendance;
    navigate('form');
  });

}
function openDaily(code) {
  const name = roster.find(row=>row[0]===code)[1];
  const key = dailyKey(day,code);
  const record = data.daily[key];
  detail.dataset.code = code;
  detail.innerHTML = '<div class="actions"><button id="closeDetail">Tutup</button></div><h2>' + escapeHtml(name) +
    '</h2><p>' + dateText.format(new Date(day)) + '</p><div id="detailActivities">' + activityTable(record) + '</div>' +
    '<form id="notes" class="stack"><label>Keterangan Zoom<textarea name="notes" rows="3" maxlength="2000" placeholder="Tulis aktivitas, hambatan, dan upaya yang disampaikan.">' +
    escapeHtml(record?.notes) + '</textarea></label><div class="actions"><button class="primary" type="submit">Simpan keterangan</button>' +
    '<button type="button" id="editNumbers">Input atau koreksi capaian</button></div></form><p id="detailMessage" role="status"></p>';
  byId('closeDetail').onclick = () => {
    if (dirty && !confirm('Keterangan belum disimpan. Tutup laporan?')) return;
    dirty = false;
    detail.close();
    renderCurrent();
  };
  byId('editNumbers').onclick = () => { selected = code; detail.close(); navigate('form'); };
  byId('notes').onsubmit = async e => {
    e.preventDefault();
    if (await save('daily',key,{notes:new FormData(e.currentTarget).get('notes')},byId('detailMessage'))) {
      reportMessage('Keterangan tersimpan.',false,byId('detailMessage'));
    }
  };
  detail.showModal();
}
function formPage() {
  const record = data.daily[dailyKey(day,selected)];
  const current = record?.numbers ? activities.map((_,i)=>activityCount(record,i)) : undefined;
  screen.innerHTML = '<h1>Form Capaian</h1>' +
    '<div class="toolbar">' + dateInput('day','Tanggal laporan',day) + '<label>Nama CS<select id="person">' +
    personOptions() + '</select></label></div><form id="numbers" class="card stack">' +
    '<label>Kehadiran Zoom<select id="formAttendance" name="attendance" required>'+
    options(attendanceChoices,attendanceStatus(record)) + '</select></label><div class="grid">' +
    activities.map(([name],i)=>'<label>'+ name + ' <small>Target ' + (targetOn(day,i) ?? '–') +
      '</small><input name="n'+i+'" type="number" inputmode="numeric" min="0" max="'+(i===1 ? 199998 : 99999)+'" step="1" required value="' +
      (current?.[i] ?? '') + '"></label>').join('') +
    '</div><div><button class="primary" type="submit">' + (current ? 'Simpan perubahan' : 'Simpan capaian &amp; kehadiran') + '</button></div></form>';
  bindPerson(startScope);
  onDateChange('day', value => { day=value; startScope(); });
  const form=byId('numbers');
  const attendanceInput=byId('formAttendance');
  const numberInputs=[...form.querySelectorAll('input[type=number]')];
  const syncRequirements=() => {
    const absent=attendanceInput.value==='Tidak Hadir';
    numberInputs.forEach(input=>{input.required=!absent;});
    form.querySelector('[type=submit]').textContent=absent && numberInputs.every(input=>input.value==='')
      ? 'Simpan Tidak Hadir' : current ? 'Simpan perubahan' : 'Simpan capaian & kehadiran';
  };
  attendanceInput.onchange=syncRequirements;
  numberInputs.forEach(input=>input.addEventListener('input',syncRequirements));
  syncRequirements();
  form.onsubmit = async event => {
    event.preventDefault();
    const input=new FormData(event.currentTarget);
    const attendance=input.get('attendance') || 'Tidak Hadir';
    if (!attendanceChoices.some(([value])=>value===attendance)) {reportMessage('Pilih kehadiran: Hadir atau Tidak Hadir.',true);return;}
    const raw=activities.map((_,i)=>String(input.get('n'+i) ?? '').trim());
    const attendanceOnly=attendance==='Tidak Hadir' && raw.every(value=>value==='');
    const patch={attendance};
    if (!attendanceOnly) {
      if (raw.some(value=>value==='')) {
        reportMessage(attendance==='Tidak Hadir' ? 'Isi seluruh capaian, atau kosongkan semuanya untuk menyimpan Tidak Hadir saja.' : 'Isi tujuh angka capaian untuk kehadiran Hadir.',true);
        return;
      }
      const numbers=raw.map(Number);
      if (numbers.some((number,i)=>!Number.isInteger(number)||number<0||number>(i===1 ? 199998 : 99999))) {reportMessage('Capaian harus berupa bilangan bulat sesuai batas kolom.',true);return;}
      patch.numbers=storedNumbers(numbers);
      patch.reportStatus=numbers.some(number=>number>0)?'sent':'missing';
    }
    if (await save('daily',dailyKey(day,selected),patch)) {
      formPage();
      const name=roster.find(person=>person[0]===selected)[1];
      if (attendanceOnly) reportMessage('Kehadiran Tidak Hadir tersimpan untuk '+name+'.');
      else reportMessage('Laporan tersimpan untuk '+name+'. Kehadiran: '+attendance+'. Status: '+(patch.reportStatus==='sent'?'Sudah Lapor':'Belum Lapor')+'.');
    }
  };

}
function bindPerson(render) {
  byId('person').onchange = e => { selected = e.target.value; reportMessage(''); render(); };
}
function weeklyPage() {
  const days = rangeDays(rangeStart,rangeEnd);
  const monthText = new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
  const shortDate = new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',timeZone:'UTC'});
  const firstMonth = monthText.format(new Date(rangeStart));
  const lastMonth = monthText.format(new Date(rangeEnd));
  const period = firstMonth===lastMonth ? firstMonth : firstMonth+' – '+lastMonth;
  screen.innerHTML = '<h1>Evaluasi Mingguan</h1>' +
    '<div class="toolbar weekly-toolbar"><form id="weeklyRange" class="range-picker" aria-label="Pilih rentang tanggal">'+
    '<label>Dari tanggal<input type="date" id="rangeStart" name="start" value="'+rangeStart+'" max="'+today+'" required></label>'+
    '<label>Sampai tanggal<input type="date" id="rangeEnd" name="end" value="'+rangeEnd+'" max="'+shiftDate(weekStart(today),6)+'" required></label>'+
    '<button type="submit" class="primary">Tampilkan</button></form>'+
    '<label>Nama CS<select id="person">' + personOptions() + '</select></label></div>' +
    '<div class="actions"><button id="previousWeek" type="button">← Minggu sebelumnya</button>'+
    '<button id="currentWeek" type="button">Minggu ini</button><button id="nextWeek" type="button"'+
    (weekStart(rangeStart)>=weekStart(today) ? ' disabled' : '')+'>Minggu berikutnya →</button>'+
    '<small id="rangeMode">'+(automaticWeek ? 'Minggu berjalan · berganti otomatis setiap Senin' : 'Rentang pilihan')+'</small></div>'+
    '<section class="card weekly-card"><div class="scroll" tabindex="0" role="region" aria-label="Tabel evaluasi per tanggal">'+
    '<table id="weeklyTable" class="weekly-table"><caption>'+escapeHtml(period)+'</caption><thead><tr>'+
    '<th rowspan="2" scope="col" class="activity-column">Aktivitas</th><th rowspan="2" scope="col">Target<br><small>per hari</small></th>'+
    days.map(d=>'<th scope="col" data-date="'+d+'" title="'+dateText.format(new Date(d))+'">'+shortDate.format(new Date(d))+'</th>').join('')+
    '<th rowspan="2" scope="col">Persentase</th></tr><tr>'+days.map(()=>'<th scope="col">Capaian</th>').join('')+'</tr></thead><tbody>'+
    activities.map(([name],i)=>{
      const goals=days.map(date=>targetOn(date,i)), variants=[...new Set(goals)];
      const goal=goals.reduce((sum,value)=>sum+(value ?? 0),0);
      const counts=days.map(d=>d>today ? undefined : activityCount(data.daily[dailyKey(d,selected)],i));
      const total=counts.reduce((sum,value)=>sum+(value ?? 0),0);
      return '<tr data-activity="'+i+'"><th scope="row" class="activity-column">'+name+'</th><td>'+(variants.length===1 ? (variants[0] ?? '–') : 'Bervariasi')+'</td>'+
        counts.map((value,j)=>'<td data-date="'+days[j]+'"><span class="day-count">'+(days[j]>today ? '–' : (value ?? 0).toLocaleString('id-ID'))+'</span>'+
          (variants.length>1 ? '<small class="day-target">Target '+(goals[j] ?? '–')+'</small>' : '')+'</td>').join('')+
        '<td class="weekly-percent">'+summaryPercent(total,goal)+'</td></tr>';
    }).join('')+'</tbody><tfoot>'+[
      ['Status laporan',d=>isReported(data.daily[dailyKey(d,selected)]) ? 'Sudah Lapor' : 'Belum Lapor'],
      ['Kehadiran',d=>attendanceStatus(data.daily[dailyKey(d,selected)])]
    ].map(([label,status])=>'<tr><th scope="row" class="activity-column">'+label+'</th><td></td>'+
      days.map(d=>'<td data-date="'+d+'">'+(d>today ? 'Belum tiba' : status(d))+'</td>').join('')+'<td></td></tr>').join('')+
    '</tfoot></table></div><p class="weekly-formula">Persentase = total capaian ÷ jumlah target per tanggal, maksimal 100%. Target yang terkunci tetap memakai nilai historis.</p></section>'+weeklyChart(days);
  bindWeeklyChart(days);
  byId('weeklyRange').onsubmit = event => {
    event.preventDefault();
    const start=byId('rangeStart').value, end=byId('rangeEnd').value;
    if (!start || !end || start>end || start>today || end>shiftDate(weekStart(today),6)) {
      reportMessage('Pilih rentang tanggal yang valid. Tanggal akhir harus sama dengan atau setelah tanggal awal.',true);return;
    }
    if ((new Date(end)-new Date(start))/86400000>=366) {
      reportMessage('Pilih rentang maksimal 366 hari.',true);return;
    }
    setWeeklyRange(start,end,false);
  };
  byId('previousWeek').onclick=()=>{
    const start=shiftDate(weekStart(rangeStart),-7);setWeeklyRange(start,shiftDate(start,6),false);
  };
  byId('nextWeek').onclick=()=>{
    const start=shiftDate(weekStart(rangeStart),7);setWeeklyRange(start,shiftDate(start,6),false);
  };
  byId('currentWeek').onclick=()=>{
    today=jakartaDate();const start=weekStart(today);setWeeklyRange(start,shiftDate(start,6),true);
  };
  bindPerson(startScope);
}
function setWeeklyRange(start,end,automatic) {
  rangeStart=start;rangeEnd=end;automaticWeek=automatic;startScope();
}
function refreshCalendar(reload = true) {
  const currentDate=jakartaDate(), changed=currentDate!==today;
  today=currentDate;
  if (reload && changed && page==='overall' && accessEnabled && !dirty && !saving) startScope();
  if (!automaticWeek || dirty || saving) return;
  const start=weekStart(today);
  const newWeek=rangeStart!==start;
  if (newWeek) {rangeStart=start;rangeEnd=shiftDate(start,6);}
  if (reload && accessEnabled && page==='weekly' && (changed || newWeek)) startScope();
}
function settingsPage() {
  screen.innerHTML = '<h1>Pengaturan Target</h1><p>Target baru berlaku untuk tanggal yang belum terkunci. Target tanggal yang sudah terkunci tidak berubah, termasuk ketika capaian diedit. Kosongkan jika aktivitas tidak memakai target.</p>' +
    '<form id="targetSettings" class="card stack"><div class="grid">' +
    activities.map(([name,target],i) => '<label>' + name +
      '<input type="number" name="t' + i + '" min="1" max="99999" step="1" inputmode="numeric" placeholder="Tanpa target" value="' +
      (target ?? '') + '"></label>').join('') +
    '</div><label>Khusus Kamis · Tanya Kabar &amp; Follow-up Potensial<input type="number" name="thursdayTarget" min="1" max="99999" step="1" required value="'+thursdayTarget+'"></label><p>Target per tanggal dikunci saat laporan pertama disimpan. Kamis otomatis memakai target khusus ini; hari lain memakai target di atas.</p>' +
    '<div><button class="primary" type="submit">Simpan target</button></div></form>';
  byId('targetSettings').onsubmit = async event => {
    event.preventDefault();
    if (!accessEnabled || !targetsReady || saving) return;
    const input = new FormData(event.currentTarget);
    const nextThursday=Number(input.get('thursdayTarget'));
    const values = storedValues(activities.map((_,i) => {
      const raw = input.get('t' + i).trim();
      return raw === '' ? null : Number(raw);
    }));
    if (!validTargets(values) || !Number.isInteger(nextThursday) || nextThursday<1 || nextThursday>99999) {
      reportMessage('Target harus berupa bilangan bulat 1–99.999, atau dikosongkan.', true);
      return;
    }
    if (!navigator.onLine) {
      reportMessage('Sambungkan internet sebelum menyimpan target. Isian Anda tetap ada di formulir.', true);
      return;
    }
    const token = scopeVersion;
    saving = true;
    setBusy(true);
    reportMessage('Menyimpan target ke server…');
    try {
      await cloud.saveTargets(values,nextThursday);
      if (token !== scopeVersion || !accessEnabled) return;
      applyTargets(values);
      thursdayTarget=nextThursday;
      dirty = false;
      settingsPage();
      reportMessage('Target tersimpan untuk tanggal yang belum terkunci. Penilaian tanggal terkunci tetap sama.');
    } catch(error) {
      reportMessage('Target gagal disimpan. ' + friendlyError(error) + ' Isian Anda tetap dipertahankan.', true);
    } finally {
      saving = false;
      setBusy(false);
    }
  };
}
function friendlyError(error) {
  const code = String(error?.code || '');
  if (code.includes('too-many-requests')) return 'Terlalu banyak percobaan. Tunggu beberapa saat.';
  if (code.includes('permission-denied')) return 'Laporan bersama belum tersedia. Hubungi pengelola aplikasi.';
  if (code.includes('failed-precondition')) return 'Database atau indeks belum siap. Minta admin memeriksa setup Firebase.';
  if (code.includes('network') || code.includes('unavailable')) return 'Koneksi ke Firebase terputus. Periksa internet lalu coba lagi.';
  return 'Layanan belum bisa diakses. Periksa koneksi dan konfigurasi Firebase.';
}
function overallWeeklyReports(groups,records,dateLabel) {
  const start=overallWeek || weekStart(today);
  const end=shiftDate(start,6);
  const counts=new Map();
  for (const record of records) {
    if (record.date>=start && record.date<=end && isReported(record)) {
      counts.set(record.csCode,(counts.get(record.csCode) ?? 0)+1);
    }
  }
  return '<section class="card" aria-labelledby="overallWeeklyHeading"><h2 id="overallWeeklyHeading">Frekuensi Laporan per CS</h2>'+
    '<div class="toolbar">'+dateInput('overallWeek','Pilih tanggal dalam pekan',start)+
    '<button type="button" id="overallThisWeek">Pekan ini</button></div>'+
    '<p>'+dateLabel.format(new Date(start))+' – '+dateLabel.format(new Date(end))+
    ' · 1 kali untuk setiap hari berstatus Sudah Lapor.</p>'+
    '<div class="overall-week-groups">'+groups.map((group,index)=>{
      const headingId='overallWeekGroup'+index;
      return '<section class="card" aria-labelledby="'+headingId+'"><h3 id="'+headingId+'">'+escapeHtml(group.label)+'</h3>'+
        '<div class="scroll overall-week-scroll" tabindex="0" role="region" aria-labelledby="'+headingId+'">'+
        '<table><thead><tr><th scope="col">Nama CS</th><th scope="col">Jumlah laporan</th></tr></thead><tbody>'+
        group.members.map(([code,name])=>'<tr data-weekly-cs="'+escapeHtml(code)+'"><th scope="row">'+escapeHtml(name)+
          '</th><td>'+(counts.get(code) ?? 0)+' kali</td></tr>').join('')+
        '</tbody></table></div></section>';
    }).join('')+'</div></section>';
}
function overallPage() {
  const codes=new Set(roster.map(([code])=>code));
  const records=Object.values(data.daily).filter(record=>codes.has(record.csCode) && record.date<=today);
  const dates=[...new Set(records.map(record=>record.date))].sort();
  const members=roster.filter(([, ,dmf])=>!overallTeam || dmf===overallTeam);
  const dmfGroups=dmfTeams.filter(dmf=>!overallTeam || dmf===overallTeam)
    .map(dmf=>({label:dmf,members:members.filter(([, ,value])=>value===dmf)}));
  const groups=overallMode==='split' ? dmfGroups : [{label:overallTeam || 'Gabungan semua DMF',members}];
  const memberCodes=new Set(members.map(([code])=>code));
  const reported=records.filter(record=>memberCodes.has(record.csCode) && record.numbers && isReported(record));
  const dateLabel=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  screen.innerHTML='<h1>Rekap Keseluruhan</h1><p>Akumulasi seluruh indikator dari semua tanggal laporan yang tersimpan.</p><div class="toolbar">'+
    '<label>DMF<select id="overallTeam">'+options([['','Semua DMF'],...dmfTeams.map(dmf=>[dmf,dmf])],overallTeam)+'</select></label>'+
    '<label>Tampilan capaian<select id="overallMode">'+options([['combined','Gabungan'],['split','Pisah per DMF']],overallMode)+'</select></label></div>'+
    '<p id="overallPeriod">'+(dates.length ? dateLabel.format(new Date(dates[0]))+' – '+dateLabel.format(new Date(dates.at(-1))) : 'Belum ada tanggal laporan tersimpan.')+'</p>'+
    '<div id="overallMetrics" class="metrics">'+[['Total CS',members.length],['Tanggal tersimpan',dates.length],['Laporan capaian',reported.length],['CS sudah melapor',new Set(reported.map(record=>record.csCode)).size]]
      .map(([label,count])=>'<div class="metric"><strong>'+count.toLocaleString('id-ID')+'</strong>'+label+'</div>').join('')+'</div>'+
    (!reported.length ? '<p id="overallEmpty" class="card">Belum ada laporan capaian untuk pilihan DMF ini.</p>' : '')+
    '<div class="summary-sections">'+overallWeeklyReports(dmfGroups,records,dateLabel)+groups.map(group=>{
      const selectedCodes=new Set(group.members.map(([code])=>code));
      const reports=records.filter(record=>selectedCodes.has(record.csCode) && record.numbers && isReported(record));
      return '<section class="card" data-overall-group="'+escapeHtml(group.label)+'"><h2>Capaian · '+escapeHtml(group.label)+'</h2>'+
        '<p>'+group.members.length+' CS · '+reports.length.toLocaleString('id-ID')+' laporan capaian · '+dates.length+' tanggal</p>'+
        '<div class="scroll"><table class="overall-table"><thead><tr><th>Indikator</th><th>Total capaian</th><th>Target seluruh tanggal</th><th>Persentase</th></tr></thead><tbody>'+
        activities.map(([name],i)=>{
          const total=reports.reduce((sum,record)=>sum+(activityCount(record,i) ?? 0),0);
          const goals=dates.map(date=>targetOn(date,i));
          const goal=goals.reduce((sum,value)=>sum+(value ?? 0)*group.members.length,0);
          return '<tr data-indicator="'+i+'"><th scope="row">'+escapeHtml(name)+'</th><td class="overall-total">'+total.toLocaleString('id-ID')+'</td><td class="overall-goal">'+
            (goals.some(value=>value!==null) ? goal.toLocaleString('id-ID') : '–')+'</td><td>'+summaryPercent(total,goal)+'</td></tr>';
        }).join('')+'</tbody></table></div></section>';
    }).join('')+'</div><p class="scoring-note">Target total menjumlahkan target historis tiap tanggal × jumlah CS dalam kelompok. Semua DMF memakai tanggal tersimpan yang sama; tanggal tanpa data tidak menambah target. Hanya laporan berstatus Sudah Lapor yang dijumlahkan. Persentase maksimal 100%.</p>';
  byId('overallTeam').onchange=event=>{overallTeam=event.target.value;overallPage();};
  byId('overallMode').onchange=event=>{overallMode=event.target.value;overallPage();};
  byId('overallWeek').onchange=event=>{
    if (!event.target.value || !event.target.validity.valid) return;
    overallWeek=weekStart(event.target.value);
    overallPage();
    byId('overallWeek').focus();
  };
  byId('overallThisWeek').onclick=()=>{
    overallWeek='';
    overallPage();
    byId('overallThisWeek').focus();
  };
}
function renderCurrent() {
  if (!scopeReady) return;
  ({daily:dailyPage, attendance:attendancePage, form:formPage, weekly:weeklyPage, settings:settingsPage,overall:overallPage})[page]();
}
function stopScope() {
  scopeVersion++;
  stops.forEach(stop => stop());
  stops = [];
  scopeReady = false;
}
function startScope() {
  stopScope();
  dirty = false;
  detail.close();
  data = {daily:{}, weekly:{}, performance:{}};
  if (!accessEnabled) return;
  if (page === 'settings') { scopeReady = targetsReady; renderCurrent(); return; }
  const token = scopeVersion;
  const waiting = page==='daily' ? 2 : 1;
  const received = new Set();
  screen.innerHTML = '<p class="card" role="status">Memuat data…</p>';
  reportMessage('');
  const fail = error => {
    if (token !== scopeVersion) return;
    scopeReady = false;
    screen.innerHTML = '<div class="card"><p>Data belum dapat dimuat.</p><button id="reloadData">Coba lagi</button></div>';
    byId('reloadData').onclick = startScope;
    reportMessage(friendlyError(error), true);
  };
  const ready = (name, snapshot) => {
    if (token !== scopeVersion || snapshot.metadata.fromCache) return;
    received.add(name);
    if (received.size !== waiting) return;
    scopeReady = true;
    if (!navigator.onLine) reportMessage('Koneksi terputus · sambungkan internet sebelum menyimpan', true);
    if (!dirty && !saving) renderCurrent();
    else if (dirty && !saving) reportMessage('Ada pembaruan data. Isian yang sedang Anda edit tetap dipertahankan.');
  };
  const dailyResult = snapshot => {
    if (token !== scopeVersion) return;
    data.daily = Object.fromEntries(snapshot.docs.map(doc => [doc.id, doc.data()]));
    ready('daily', snapshot);
  };
  if (page === 'daily' || page === 'attendance') {
    if (page==='daily') {
      stops.push(cloud.watchDaily({startDate:weekStart(day),endDate:day}, snapshot=>{
        if (token!==scopeVersion) return;
        data.performance=Object.fromEntries(snapshot.docs.map(doc=>[doc.id,doc.data()]));
        ready('performance',snapshot);
      },fail));
    }
    stops.push(cloud.watchDaily({date:day}, dailyResult, fail));
  } else if (page === 'form') {
    const key = dailyKey(day, selected);
    stops.push(cloud.watchRecord('daily', key, snapshot => {
      if (token !== scopeVersion) return;
      data.daily = snapshot.exists() ? {[key]:snapshot.data()} : {};
      ready('daily', snapshot);
    }, fail));
  } else if (page === 'weekly') {
    stops.push(cloud.watchDaily({csCode:selected, startDate:rangeStart, endDate:rangeEnd}, dailyResult, fail));
  } else if (page==='overall') {
    stops.push(cloud.watchDaily({endDate:today},dailyResult,fail));
  }
}
function navigate(next) {
  if (saving || (dirty && !confirm('Isian belum disimpan. Pindah halaman?'))) return;
  refreshCalendar(false);
  page = next;
  document.querySelectorAll('[data-page]').forEach(button => button.setAttribute('aria-current', String(button.dataset.page === page)));
  startScope();
}
function showAccessPanel(title, text, retry = false) {
  targetsStop?.();
  targetDaysStop?.();targetDaysStop=null;targetDaysReady=false;targetDays={};thursdayTarget=300;
  targetsStop = null;
  targetsReady = false;
  applyTargets(defaultTargets);
  accessEnabled = false;
  stopScope();
  dirty = false;
  detail.close();
  data = {daily:{}, weekly:{}, performance:{}};
  screen.innerHTML = '';
  byId('sessionPanel').hidden = true;
  byId('accessPanel').hidden = false;
  byId('accessTitle').textContent = title;
  byId('accessMessage').textContent = text;
  byId('retryConnection').hidden = !retry;
}
document.querySelectorAll('[data-page]').forEach(button => button.onclick = () => navigate(button.dataset.page));
for (const event of ['input','change']) {
  document.addEventListener(event, e => {
    if (e.target.closest('#screen form, #detail form')) dirty = true;
  });
}
window.addEventListener('beforeunload', event => {
  if (dirty || saving) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('offline', () => {
  if (accessEnabled) reportMessage('Koneksi terputus · sambungkan internet sebelum menyimpan', true);
});
window.addEventListener('online', () => {
  if (accessEnabled) reportMessage('Internet tersedia · menghubungkan kembali…');
});
window.addEventListener('focus',()=>refreshCalendar());
document.addEventListener('visibilitychange',()=>{if (!document.hidden) refreshCalendar();});
window.setInterval(()=>refreshCalendar(),60000);
byId('retryConnection').onclick = () => location.reload();
async function boot() {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  showAccessPanel('Membuka laporan…', 'Menghubungkan ke penyimpanan laporan bersama.');
  try {
    const response = await fetch('/app-config.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Konfigurasi aplikasi belum tersedia.');
    accessKey = (await response.json()).workspaceId;
    if (typeof accessKey !== 'string' || !/^[a-f0-9]{64}$/.test(accessKey)) throw new Error('Konfigurasi aplikasi tidak valid.');
    cloud = await import('./firebase-client.js');
    await cloud.connect(accessKey);
    workspaceStop = cloud.watchWorkspace(snapshot => {
      const workspace = snapshot.data();
      if (!workspace?.active || !Array.isArray(workspace.roster) || !workspace.roster.length) {
        showAccessPanel('Laporan belum tersedia', 'Laporan bersama sedang dinonaktifkan. Hubungi pengelola aplikasi.');
        return;
      }
      if (accessEnabled) return;
      roster = workspace.roster.filter(person => String(person.name).trim().toLocaleUpperCase('id-ID') !== 'RND')
        .map(person => [person.code,String(person.name).trim().toLocaleUpperCase('id-ID'),person.team]);
      selected = roster[0][0];
      accessEnabled = true;
      let started=false;
      const targetsChanged=()=>{
        if (!targetsReady || !targetDaysReady || !accessEnabled) return;
        if (!started) {
          started=true;
          byId('accessPanel').hidden=true;byId('sessionPanel').hidden=false;byId('navigation').hidden=false;navigate('daily');
        } else {
          if (!dirty && !saving) renderCurrent();
          else if (!saving) reportMessage('Target diperbarui. Isian yang sedang Anda edit tetap dipertahankan.');
          if (detail.open && byId('detailActivities')) byId('detailActivities').innerHTML=activityTable(data.daily[dailyKey(day,detail.dataset.code)]);
        }
      };
      targetDaysStop=cloud.watchTargetDays(snapshot=>{
        if (snapshot.metadata.fromCache) return;
        const locks={};
        for (const doc of snapshot.docs) {
          const lock=doc.data();
          if (!validTargets(lock.values) || lock.date!==doc.id) {
            showAccessPanel('Target historis belum dapat dimuat','Format target terkunci tidak valid.',true);return;
          }
          locks[doc.id]=Array.from(lock.values);
        }
        targetDays=locks;targetDaysReady=true;targetsChanged();
      },error=>showAccessPanel('Target historis belum dapat dimuat',friendlyError(error),true));
      targetsStop = cloud.watchTargets(targetSnapshot => {
        if (targetSnapshot.metadata.fromCache) return;
        const values = targetSnapshot.exists() ? targetSnapshot.data().values : defaultTargets;
        if (!validTargets(values)) {
          showAccessPanel('Pengaturan belum dapat dimuat', 'Format target tidak valid. Hubungi pengelola aplikasi.', true);
          return;
        }
        applyTargets(values);
        const special=targetSnapshot.exists() ? (targetSnapshot.data().thursdayTarget ?? 300) : 300;
        if (!Number.isInteger(special) || special<1 || special>99999) {
          showAccessPanel('Target belum dapat dimuat','Target khusus Kamis tidak valid.',true);return;
        }
        thursdayTarget=special;
        targetsReady = true;
        targetsChanged();
      }, error => {
        showAccessPanel('Target belum dapat dimuat', friendlyError(error), true);
      });
    }, error => {
      showAccessPanel('Laporan belum dapat dibuka', friendlyError(error), true);
    });
  } catch(error) {
    showAccessPanel('Koneksi belum tersedia', error.message?.startsWith('Konfigurasi Firebase') ? error.message : 'Periksa koneksi internet, lalu coba lagi.', true);
  }
}
boot();
