const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({
  finiteNumberOrNull:value=>value===null||value===undefined||value===''||typeof value==='boolean'?null:Number.isFinite(+value)?+value:null,
  addDays:(date,n)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)},
  mondayOf:date=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)},
  syncedSportFamily:type=>({Run:'run',Ride:'ride',Swim:'swim',Strength:'strength',Mobility:'mobility'}[type]||'other'),
  workoutSportFamilyForSync:workout=>({Run:'run',Ride:'ride',Swim:'swim',Strength:'strength',Mobility:'mobility'}[workout.type]||'other'),
  wellnessRecordDate:r=>(r.id||r.date||'').slice(0,10),
  estimatedWorkoutMinutes:w=>w.distanceKm*5,parseTimeToSeconds:t=>Number(t?.split(':')[0])*3600+Number(t?.split(':')[1])*60+Number(t?.split(':')[2]),
});
vm.runInContext(fs.readFileSync('js/week-dashboard.js','utf8'),ctx);
const today='2026-12-30', now=Date.parse(today+'T12:00:00Z'),sync={fetchedAt:today+'T10:00:00Z',oldest:'2026-12-01',newest:today,droppedCount:0};
const workouts={'2026-12-28':{type:'Run',distanceKm:10,durationMinutes:50},'2026-12-29':{type:'Swim',distanceKm:2,durationMinutes:40},'2026-12-31':{type:'Ride',distanceKm:30,durationMinutes:60},'2027-01-03':{type:'Race',distanceKm:21.1,targetTime:'1:23:00'},'2026-12-30':{type:'Rest'}};
const activities=[{id:'a',date:'2026-12-28',type:'Run',distanceKm:10,durationMinutes:50,name:'<img src=x>',startDateLocal:'2026-12-28T15:00:00'},{id:'a',date:'2026-12-28',type:'Run',distanceKm:10,durationMinutes:50},{id:'b',date:'2026-12-29',type:'Swim',distanceKm:1.9,durationMinutes:40},{id:'c',date:'2026-12-30',type:'Ride',distanceKm:null,durationMinutes:30,name:'Bike'},{id:'future',date:'2027-01-01',type:'Ride',distanceKm:99,durationMinutes:120},{id:'old',date:'2026-12-27',type:'Run',distanceKm:99,durationMinutes:99}];
const build=(options={})=>ctx.buildWeekDashboard({today,now,workouts,activities,sync,...options});
test('current calendar week, planned and performed time per sport, dedup and future exclusion',()=>{
  const s=build(); assert.equal(s.start,'2026-12-28');assert.equal(s.end,'2027-01-03');
  assert.equal(s.actual.value,120);assert.equal(s.actual.count,3);assert.equal(s.planned.value,233);assert.equal(s.covered,true);
  assert.equal(s.sports.find(x=>x.id==='run').plannedDistance.value,31.1);
  assert.equal(s.sports.find(x=>x.id==='swim').actualDistance.value,1.9);
  assert.equal(s.sports.find(x=>x.id==='ride').actualDistance.known,0);
  assert.equal(s.latest.id,'c');assert.equal(s.daily.at(-1).future,true);
});
test('no data or stale data does not become zero performance; partial values marked',()=>{
  const missing=build({activities:[],sync:{}});assert.equal(missing.covered,false);
  assert.equal(ctx.weekDashboardDisplay(missing.actual,{covered:missing.covered}),'—');
  const stale=build({sync:{...sync,fetchedAt:'2026-12-28T10:00:00Z'}});assert.equal(stale.covered,false);
  assert.match(ctx.weekDashboardDisplay(stale.actual,{covered:false}),/^≥ /);
  const empty=build({activities:[]});assert.equal(ctx.weekDashboardDisplay(empty.actual,{covered:true}),'0 min');
  assert.equal(build({sync:{...sync,droppedCount:1}}).covered,false);
});
test('support plan and actual data remain separate, missing duration not invented',()=>{
  const s=build({workouts:{'2026-12-28':{type:'Ride',distanceKm:30}},support:{'2026-12-28':[{kind:'strength',routine:{minutes:22},done:true},{kind:'mobility',routine:{minutes:10},reason:'blocked'}]}});
  assert.equal(s.sports.find(x=>x.id==='ride').planned.known,0);
  assert.equal(s.sports.find(x=>x.id==='strength').planned.value,22);
  assert.equal(s.sports.find(x=>x.id==='strength').actual.count,0);
  assert.equal(s.sports.find(x=>x.id==='mobility').planned.count,0);
});
test('recovery charts preserve missing days, avoid zeros and do not fabricate metrics',()=>{
  const s=build({wellness:[{id:'2026-12-28',hrv:55,sleepSecs:0},{id:'2026-12-30',hrv:61,restingHR:42,sleepSecs:28800},{id:'2026-12-31',hrv:999}]});
  const h=s.recovery[0];assert.equal(h.latest.value,61);assert.equal(h.average,58);assert.equal(h.points.filter(p=>p.value!==null).length,2);
  assert.equal(s.recovery[2].points.filter(p=>p.value!==null).length,1);
  const html=ctx.weekDashboardMarkup(s);assert.match(html,/1.900 m/);assert.match(html,/8u 00/);assert.match(html,/Laatste activiteitensync/);assert.match(html,/Rusthartslag/);
});
test('rendered latest session escaped; no raw HTML or accidental mutation',()=>{
  const pick=activities.slice(0,1);const before=JSON.stringify({workouts,pick});const s=build({activities:pick});const html=ctx.weekDashboardMarkup(s);
  assert.match(html,/&lt;img src=x&gt;/);assert.doesNotMatch(html,/<img src=x>/);assert.equal(JSON.stringify({workouts,pick}),before);
  assert.match(fs.readFileSync('index.html','utf8'),/id="weekDashboard"/);
  assert.match(fs.readFileSync('sw.js','utf8'),/week-dashboard.js\?v=1149-weekdashboard/);
});
