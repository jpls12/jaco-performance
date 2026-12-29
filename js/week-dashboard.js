/* Read-only training summary. No changes to the planner, sync, or exports. */
const WEEK_DASHBOARD_SPORTS=[
  {id:'run',label:'Hardlopen',color:'#b9e987',unit:'km'},
  {id:'ride',label:'Fietsen',color:'#80c9f3',unit:'km'},
  {id:'swim',label:'Zwemmen',color:'#76ded7',unit:'m'},
  {id:'strength',label:'Kracht',color:'#efc18d'},
  {id:'mobility',label:'Mobiliteit',color:'#c7b4f1'},
  {id:'other',label:'Overig',color:'#a9b5b0'}
];

function weekDashboardNumber(value){
  const number=finiteNumberOrNull(value);
  return number!==null && number>=0?number:null;
}
function weekDashboardTotal(items,key){
  const known=items.map(item=>weekDashboardNumber(item[key])).filter(value=>value!==null);
  return {value:known.reduce((sum,value)=>sum+value,0),known:known.length,count:items.length};
}
function weekDashboardPlanRow(date,workout){
  if(!workout || workout.type==='Rest') return null;
  const sport=workout.type==='Race'?'run':workoutSportFamilyForSync(workout);
  let minutes=weekDashboardNumber(workout.durationMinutes),estimated=false;
  const distance=weekDashboardNumber(workout.distanceKm);
  if(minutes===0) minutes=null;
  if(minutes===null && workout.type==='Race'){
    const seconds=parseTimeToSeconds(workout.targetTime);
    if(seconds>0){minutes=seconds/60;estimated=true;}
  }else if(minutes===null && sport==='run' && distance>0){
    minutes=estimatedWorkoutMinutes(workout);estimated=true;
  }
  return {date,sport,durationMinutes:minutes,distanceKm:distance,estimated};
}
function buildWeekDashboard({today,workouts={},activities=[],sync={},wellness=[],support={},now=Date.now()}){
  const start=mondayOf(today),end=addDays(start,6);
  const days=Array.from({length:7},(_,i)=>addDays(start,i));
  const plans=days.flatMap(date=>{
    const main=weekDashboardPlanRow(date,workouts[date]);
    const extras=(support[date]||[]).filter(s=>!s.reason&&s.routine&&(!main||main.sport!==s.kind))
      .map(s=>({date,sport:s.kind,durationMinutes:weekDashboardNumber(s.routine.minutes),distanceKm:null,estimated:false}));
    return main?[main,...extras]:extras;
  });
  // Upstream cache already reconciles cross-source duplicates. Deduplicate identical IDs here as well.
  const unique=new Map();
  for(const a of activities){
    if(a?.id && a.date>=start && a.date<=today && !unique.has(String(a.id))) unique.set(String(a.id),a);
  }
  const actual=[...unique.values()].map(a=>({...a,sport:syncedSportFamily(a.type)}));
  const stamp=Date.parse(sync.fetchedAt||'');
  const fetched=Number.isFinite(stamp);
  const fresh=fetched&&now-stamp>=0&&now-stamp<=86400000;
  const covered=fetched&&fresh&&sync.oldest<=start&&sync.newest>=today&&!(Number(sync.droppedCount)>0);
  const daily=days.map(date=>({date,future:date>today,
    covered:date<=today&&fetched&&fresh&&sync.oldest<=date&&sync.newest>=date&&!(Number(sync.droppedCount)>0),
    planned:weekDashboardTotal(plans.filter(p=>p.date===date),'durationMinutes'),
    actual:weekDashboardTotal(actual.filter(a=>a.date===date),'durationMinutes')}));
  const sports=WEEK_DASHBOARD_SPORTS.map(sport=>{
    const planned=plans.filter(p=>p.sport===sport.id),done=actual.filter(a=>a.sport===sport.id);
    return {...sport,planned:weekDashboardTotal(planned,'durationMinutes'),actual:weekDashboardTotal(done,'durationMinutes'),
      plannedDistance:weekDashboardTotal(planned,'distanceKm'),actualDistance:weekDashboardTotal(done,'distanceKm'),
      estimated:planned.some(p=>p.estimated)};
  });
  const recoveryDays=Array.from({length:7},(_,i)=>addDays(today,i-6));
  const byDate=new Map();
  for(const row of wellness){
    const date=wellnessRecordDate(row);
    if(date&&recoveryDays.includes(date)) byDate.set(date,row);
  }
  const recovery=[{key:'hrv',label:'HRV',unit:'ms'},{key:'restingHR',label:'Rusthartslag',unit:'bpm'},{key:'sleepSecs',label:'Slaap',unit:'s'}].map(metric=>{
    const points=recoveryDays.map(date=>{
      const val=weekDashboardNumber(byDate.get(date)?.[metric.key]);
      return {date,value:val>0?val:null};
    });
    const values=points.filter(p=>p.value!==null),latest=values.at(-1)||null;
    return {...metric,points,latest,average:values.length?values.reduce((n,p)=>n+p.value,0)/values.length:null};
  });
  const latest=actual.slice().sort((a,b)=>String(b.startDateLocal||b.date).localeCompare(String(a.startDateLocal||a.date)))[0]||null;
  return {start,end,today,sports,daily,recovery,latest,fetched,fresh,covered,stamp,
    planned:weekDashboardTotal(plans,'durationMinutes'),actual:weekDashboardTotal(actual,'durationMinutes'),
    estimated:plans.some(p=>p.estimated)};
}
function weekDashboardDuration(minutes){
  const total=Math.round(minutes),hours=Math.floor(total/60),rest=total%60;
  return hours?`${hours}u ${String(rest).padStart(2,'0')}`:`${rest} min`;
}
function weekDashboardDisplay(total,{covered=true,estimated=false,format=weekDashboardDuration}={}){
  if(!total.known){if(!total.count&&covered)return format(0);return '—';}
  const partial=total.known<total.count||!covered;
  return `${estimated?'± ':partial?'≥ ':''}${format(total.value)}${estimated&&partial?' (deel)':''}`;
}
function weekDashboardEscape(text){
  return String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function weekDashboardDate(date){
  return new Date(date+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'short'});
}
function weekDashboardMarkup(summary,{wellnessState=""}={}){
  const esc=weekDashboardEscape;
  const actOptions={covered:summary.covered};
  const fmt=(n,d=1)=>n.toLocaleString('nl-NL',{maximumFractionDigits:d});
  const distance=(total,s,options)=>weekDashboardDisplay(total,{...options,format:n=>`${fmt(s.id==='swim'?n*1000:n,s.id==='swim'?0:1)} ${s.unit}`});
  const scale=Math.max(1,...summary.daily.flatMap(d=>[d.planned.value,d.actual.value]));
  const syncLabel=!summary.fetched?'Nog niet gesynchroniseerd':`Laatste activiteitensync: ${new Date(summary.stamp).toLocaleString('nl-NL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Amsterdam'})}`;
  const recVal=(metric,n)=>metric.key==='sleepSecs'?weekDashboardDuration(n/60):`${fmt(n,0)} ${metric.unit}`;
  return `<div class="wd-head"><div><p class="label">Voortgang · alle sporten</p><h2 id="weekDashboardTitle">Deze week</h2><p class="help">${esc(weekDashboardDate(summary.start))} – ${esc(weekDashboardDate(summary.end))}</p></div><span class="wd-badge ${summary.covered?'wd-ok':'wd-warn'}">${summary.covered?'Sync actueel':'Data controleren'}</span></div>
  <div class="wd-totals"><div><span>Gepland · hele week</span><strong>${esc(weekDashboardDisplay(summary.planned,{estimated:summary.estimated}))}</strong><small>${summary.planned.count} sessies</small></div><div><span>Uitgevoerd · t/m vandaag</span><strong>${esc(weekDashboardDisplay(summary.actual,actOptions))}</strong><small>${summary.actual.count} geregistreerd</small></div></div>
  <div class="wd-sports">${summary.sports.map(s=>{
    if(!['run','ride','swim'].includes(s.id)&&!s.planned.count&&!s.actual.count)return '';
    const p=weekDashboardDisplay(s.planned,{estimated:s.estimated}),a=weekDashboardDisplay(s.actual,actOptions);
    const bar=s.planned.value>0&&s.planned.known===s.planned.count&&s.actual.known>0?Math.min(100,s.actual.value/s.planned.value*100):0;
    return `<article class="wd-sport" style="--sport:${s.color}"><div class="wd-sport-name"><i aria-hidden="true"></i><h3>${s.label}</h3></div><div class="wd-sport-values"><div><span>Uitgevoerd</span><strong>${esc(s.unit?distance(s.actualDistance,s,actOptions):a)}</strong></div><div><span>Gepland</span><strong>${esc(s.unit?distance(s.plannedDistance,s,{}):p)}</strong></div></div><div class="wd-track" aria-hidden="true"><span style="width:${bar.toFixed(1)}%"></span></div>${s.unit?`<small>${esc(a)} / ${esc(p)} tijd</small>`:`<small>${s.actual.count} / ${s.planned.count} sessies</small>`}</article>`;
  }).join('')}</div>
  <div class="wd-section-head"><h3>Trainingsminuten per dag</h3><span><i class="wd-legend-plan"></i> Plan <i class="wd-legend-done"></i> Uitgevoerd</span></div>
  <div class="wd-days">${summary.daily.map(d=>{
    const label=new Date(d.date+'T12:00:00').toLocaleDateString('nl-NL',{weekday:'short'});
    const a=weekDashboardDisplay(d.actual,{covered:d.covered}),p=weekDashboardDisplay(d.planned);
    return `<div class="wd-day" aria-label="${esc(`${label}: gepland ${p}, uitgevoerd ${d.future?'nog niet':a}`)}"><div class="wd-bars"><span class="wd-plan" style="height:${Math.round(d.planned.value/scale*100)}%"></span><span class="wd-done${d.future||!d.covered?' wd-unverified':''}" style="height:${Math.round(d.actual.value/scale*100)}%"></span></div><strong>${esc(label)}</strong><small>${d.future?'–':esc(d.actual.known||d.covered?Math.round(d.actual.value)+(d.covered&&d.actual.known===d.actual.count?'':'*'):'—')}</small></div>`;
  }).join('')}</div>
  <div class="wd-section-head"><h3>Herstel · laatste 7 dagen</h3><span>${esc(wellnessState||"Gemeten waarden")}</span></div><div class="wd-recovery">${summary.recovery.map(m=>{
    const latest=m.latest;
    const vals=m.points.filter(p=>p.value!==null).map(p=>p.value);
    const min=Math.min(...vals),max=Math.max(...vals);
    const chart=m.points.map(p=>`<span title="${esc(`${weekDashboardDate(p.date)}: ${p.value!==null?recVal(m,p.value):'geen meting'}`)}" class="${p.value===null?'wd-gap':''}" style="height:${p.value===null?10:min===max?62:20+(p.value-min)/(max-min)*80}%"></span>`).join('');
    return `<div class="wd-recovery-card"><span>${m.label}</span><strong>${latest?esc(recVal(m,latest.value)):'—'}</strong><small>${latest?`${esc(weekDashboardDate(latest.date))} · ${latest.date===summary.today||latest.date===addDays(summary.today,-1)?'recent':'oudere meting'}`:'Nog geen gegevens'}</small><div class="wd-mini-bars" role="img" aria-label="${esc(m.points.map(p=>`${weekDashboardDate(p.date)}: ${p.value!==null?recVal(m,p.value):'geen meting'}`).join('; '))}">${chart}</div><small>${vals.length?`Gem. ${esc(recVal(m,m.average))} · ${vals.length}/7 dagen`:'0/7 metingen'}</small></div>`;
  }).join('')}</div>
  <div class="wd-latest">${summary.latest?`<div><p class="label">Laatste training</p><strong>${esc(summary.latest.name)}</strong><small>${esc(weekDashboardDate(summary.latest.date))} · ${summary.latest.durationMinutes!=null?esc(weekDashboardDuration(summary.latest.durationMinutes)):'duur onbekend'}</small></div><button id="weekDashboardLatest" class="secondary" type="button">Bekijk analyse →</button>`:'<p class="help">Nog geen activiteit voor deze week beschikbaar.</p>'}</div>
  <p class="wd-foot help">${esc(syncLabel)}. ${summary.covered?'Sync omvat deze week t/m vandaag.':'Onvolledige of oudere sync; — betekent onbekend, niet rust.'} ≥ is een bekend minimum; ± is een schatting. Uitgevoerd telt alleen gesynchroniseerde activiteiten. Lokale krachtregistraties blijven apart om dubbeltelling te voorkomen.</p>`;
}
function renderWeekDashboard(){
  const root=document.getElementById('weekDashboard');
  if(!root) return;
  const today=todayDateString();
  const summary=buildWeekDashboard({today,workouts:allWorkouts(),activities:Object.values(syncedActivities),sync:activitySyncMeta,wellness:latestWellnessRecords,support:typeof supportWeekPlan==='function'?supportWeekPlan(today):{}});
  const wellnessState=document.getElementById("dashboardError")?.textContent?.trim()?"Herstel niet vernieuwd": "";
  root.innerHTML=weekDashboardMarkup(summary,{wellnessState});
  const latest=document.getElementById('weekDashboardLatest');
  if(latest&&summary.latest){latest.onclick=()=>{switchView('dashboard');resultSportFilter='all';selectActivityResult(summary.latest.id);};}
}
