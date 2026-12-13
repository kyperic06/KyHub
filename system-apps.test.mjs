import assert from 'node:assert/strict';
import {test} from 'node:test';
import {calculate,convert} from './calculator-model.mjs';
import {alarmNext,clockDefaults,clockDue,clockString,elapsed,remaining} from './clock-model.mjs';
import {calendarDefaults,calendarReminders,dateKey,exportCalendar,importCalendar,mergeImport,occurrences,recurrenceRule,updateImported} from './calendar-model.mjs';
import {installedApps,itemRoute,searchCatalog} from './catalog.mjs';

test('each built-in is uniquely searchable with its own launch route',()=>{
  for(const app of installedApps){
    assert.deepEqual(searchCatalog(app.name).filter(item=>item.name===app.name),[app]);
    assert.equal(itemRoute(app),'app/'+app.id);
  }
});
test('precedence, implicit multiplication, unary signs and right-associative powers',()=>{
  assert.equal(calculate('2+3*4'),14);
  assert.equal(calculate('2(3+4)'),14);
  assert.equal(calculate('2^3^2'),512);
  assert.equal(calculate('-3^2'),-9);
  assert.equal(calculate('2^-3'),.125);
});
test('percentages, trig, factorial, roots and logarithms',()=>{
  assert.equal(calculate('200 + 10%'),220);
  assert.equal(calculate('200 - 10%'),180);
  assert.equal(calculate('10% * 200'),20);
  assert.equal(calculate('sin(30) + cos(60)'),1);
  assert.equal(calculate('sin(π/2)',false),1);
  assert.equal(calculate('sqrt(81)+ln(e)+cbrt(8)+log(100)'),14);
  assert.equal(calculate('5!'),120);
  assert.equal(calculate('0.1+0.2'),.3);
  assert.throws(()=>calculate('1/0'));
  assert.throws(()=>calculate('sqrt(-1)'));
  assert.throws(()=>calculate('tan(90)'));
  assert.throws(()=>calculate('2**3'));
});
test('unit conversion handles both offsets and scale',()=>{
  assert.equal(convert(32,'Temperature',1,0),0);
  assert.equal(convert(100,'Temperature',0,1),212);
  assert.equal(convert(1,'Length',7,0),1609.344);
});
test('clock uses timestamps and emits a completed timer only once',()=>{
  const state=structuredClone(clockDefaults);
  state.timers.push({id:'t',deadline:2000,remaining:1000,label:'Tea',sound:'gentle',duration:1000});
  assert.equal(remaining(state.timers[0],1750),250);
  assert.equal(elapsed({started:1000,elapsed:500},2200),1700);
  assert.equal(clockString(3723100),'01:02:04');
  assert.deepEqual(clockDue(state,2200).map(alert=>alert.body),['Tea']);
  assert.deepEqual(clockDue(state,2300),[]);
  assert.equal(state.timers[0].finished,true);
});
test('next alarm follows device-local day and repeat choices',()=>{
  const monday=new Date(2026,11,14,7,1);
  const due=alarmNext({days:[1,3],time:'07:00'},monday.getTime());
  assert.equal(due,new Date(2026,11,16,7).getTime());
  assert.equal(alarmNext({days:[],time:'07:00'},monday.getTime()),new Date(2026,11,15,7).getTime());
  const state=structuredClone(clockDefaults);
  state.alarms.push({id:'a',time:'07:00',days:[],enabled:true,next:due,label:'Wake up',sound:'chime'});
  assert.equal(clockDue(state,due+3000)[0].body,'Wake up');
  assert.equal(state.alarms[0].enabled,false);
});
const event={id:'a',uid:'uid-1',calendar:'personal',title:'Planning, review',location:'KyOS; local',description:'Two\nlines',
  start:'2026-12-14',end:'2026-12-15',allDay:true,rrule:'FREQ=DAILY;COUNT=3',reminder:0,modified:Date.now()};
const eventState=()=>({...structuredClone(calendarDefaults),events:[{...event}]});
test('iCalendar round trip keeps content, all-day dates, recurrence and alarms',()=>{
  const state=eventState();
  const d=importCalendar(exportCalendar(state),'personal');
  assert.equal(d.events[0].description,'Two\nlines');
  assert.equal(d.events[0].location,'KyOS; local');
  assert.equal(d.events[0].allDay,true);
  assert.equal(d.events[0].importedAlarm,true);
  mergeImport(state,d);mergeImport(state,d);
  assert.equal(state.events.length,1);
  const {items}=occurrences(state,new Date(2026,11,12),new Date(2026,11,20));
  assert.deepEqual(items.map(item=>dateKey(item.start)),['2026-12-14','2026-12-15','2026-12-16']);
  const rem=calendarReminders(state,+new Date(2026,11,13,23,59),+new Date(2026,11,14,0,1));
  assert.equal(rem.length,1);
});
test('custom recurrence applies weekdays and a local date limit',()=>{
  const state=eventState();
  state.events[0].allDay=false;
  state.events[0].start='2026-12-14T09:00';
  state.events[0].end='2026-12-14T10:00';
  state.events[0].rrule=recurrenceRule({frequency:'WEEKLY',interval:1,days:['MO','WE'],end:'until',until:'2026-12-24',allDay:false});
  const dates=occurrences(state,new Date(2026,11,12),new Date(2026,11,30)).items.map(item=>dateKey(item.start));
  assert.deepEqual(dates,['2026-12-14','2026-12-16','2026-12-21','2026-12-23']);
});
test('ICS import preserves zoned start times, exclusions, exceptions and edited summaries',()=>{
  const feed=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:test','SUMMARY:Original',
    'DTSTART;TZID=America/New_York:20260307T090000','DTEND;TZID=America/New_York:20260307T100000',
    'RRULE:FREQ=DAILY;COUNT=4','EXDATE;TZID=America/New_York:20260309T090000','END:VEVENT',
    'BEGIN:VEVENT','UID:test','RECURRENCE-ID;TZID=America/New_York:20260310T090000','SUMMARY:Moved',
    'DTSTART;TZID=America/New_York:20260310T130000','DTEND;TZID=America/New_York:20260310T140000','END:VEVENT','END:VCALENDAR'].join('\r\n');
  const state=structuredClone(calendarDefaults);
  mergeImport(state,importCalendar(feed,'personal'));
  const master=state.events[0];
  state.events[0]=updateImported(master,{...master,title:'Renamed'},true,true);
  const events=occurrences(state,new Date('2026-03-06'),new Date('2026-03-12')).items;
  assert.deepEqual(events.map(item=>item.start.toISOString()),['2026-03-07T14:00:00.000Z','2026-03-08T13:00:00.000Z','2026-03-10T17:00:00.000Z']);
  assert.deepEqual(events.map(item=>item.event.title),['Renamed','Renamed','Moved']);
  assert.match(exportCalendar(state),/EXDATE;TZID=America\/New_York:20260309T090000/);
});
