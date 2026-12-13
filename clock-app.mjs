import {button,confirmAction,field,id,input,modal,node,readState,row,select,statusLine,tabs,text,title,writeState} from './app-kit.mjs';
import {alarmNext,clockDefaults,clockString,elapsed,remaining,sounds,weekdays} from './clock-model.mjs';
import {previewSound,requestNotifications,unlockAudio} from './system-alerts.mjs';

const features=[['world','World clock'],['alarms','Alarms'],['stopwatch','Stopwatch'],['timers','Timers']];
const aliases={'America/New_York':'New York USA Eastern','America/Los_Angeles':'Los Angeles USA Pacific',
  'Asia/Kolkata':'Kolkata Mumbai Delhi India','Asia/Calcutta':'Kolkata Mumbai Delhi India','Asia/Tokyo':'Tokyo Japan',
  'Europe/London':'London United Kingdom UK','Europe/Paris':'Paris France','Australia/Sydney':'Sydney Australia',
  'Australia/Melbourne':'Melbourne Australia','Asia/Singapore':'Singapore','Pacific/Auckland':'Auckland New Zealand',
  'Asia/Dubai':'Dubai UAE','America/Toronto':'Toronto Canada','America/Sao_Paulo':'São Paulo Brazil',
  'Asia/Shanghai':'Shanghai Beijing China','Africa/Johannesburg':'Johannesburg South Africa'};
const fallback=['UTC',...Object.keys(aliases),'Australia/Brisbane','Australia/Perth','Australia/Adelaide',
  'Asia/Hong_Kong','Asia/Seoul','America/Chicago','America/Denver','America/Mexico_City','Europe/Berlin','Europe/Rome','Europe/Madrid'];
const namedZones = [...new Set(['UTC',...(Intl.supportedValuesOf?.('timeZone')??fallback),...Object.keys(aliases)])].filter(zone=>{
  try { new Intl.DateTimeFormat('en',{timeZone:zone}); return true; }
  catch { return false; }
});
const zoneName = zone => zone.split('/').at(-1).replaceAll('_',' ');
const zoneRegion = zone => zone.split('/').slice(0,-1).join(' / ').replaceAll('_',' ') || 'Coordinated Universal Time';
const tidy = value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase();
const keyedZones = namedZones.map(zone=>({zone,name:zoneName(zone),terms:tidy(zone+' '+zoneName(zone)+' '+(aliases[zone]??''))}));
const zoneFormatters=new Map();
const getZoneFormat = zone => {
  if (!zoneFormatters.has(zone)) zoneFormatters.set(zone,new Intl.DateTimeFormat(undefined,
    {timeZone:zone,weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'}));
  return zoneFormatters.get(zone);
};

export function mount(host) {
  host.classList.add('app-stack');
  const notice=statusLine();
  const panel=node('div',{className:'app-stack'});
  let state=readState('clock',clockDefaults);
  let tickElements=[];
  let runningTab='';

  function change(edit, draw=true) {
    state=readState('clock',clockDefaults);
    edit(state);
    writeState('clock',state);
    if(draw)render();
  }
  function render() {
    runningTab=state.tab;
    tickElements=[];
    host.replaceChildren(tabs(features,state.tab,tab=>change(draft=>draft.tab=tab),'Clock tools'),panel,notice);
    panel.replaceChildren();
    ({world:showWorld,alarms:showAlarms,stopwatch:showStopwatch,timers:showTimers}[state.tab]??showWorld)();
    tickDisplay();
  }
  function getSound(value) {
    return select('Sound',sounds,value);
  }
  function demoSound(control) {
    return button('Play sound',async()=>{
      const ready=await unlockAudio();
      notice.textContent=ready&&previewSound(control.value)?
        (control.value==='silent'?'Silent selected.':'Sound preview played.'):'Audio is unavailable in this browser session.';
    });
  }
  function availability() {
    return text('Keep KyOS open for alerts. Browsers can suspend tabs, and this site cannot reliably ring while closed or suspended. Enable sound after opening KyOS.');
  }
  function alertTools() {
    return row(button('Enable sound',async()=>{
      notice.textContent=await unlockAudio()?'Sound enabled for this session.':'Sound is unavailable in this session.';
    }),button('Enable notifications',async()=>{notice.textContent=await requestNotifications();}));
  }

  function showWorld() {
    const body=node('section',{className:'app-section app-stack'});
    body.append(row(title('World clock'),button('Add city',addZone,{class:'app-primary'})));
    const local=Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    for (const zone of [local,...state.zones.filter(zone=>zone!==local)]) {
      const value=node('time',{className:'clock-reading'});
      tickElements.push(now=>value.textContent=getZoneFormat(zone).format(now));
      const line=node('div',{className:'clock-line'},node('div',{},node('strong',{text:zoneName(zone)}),
        text(zone===local?'This device':zoneRegion(zone))),value);
      if(zone!==local) line.append(button('Remove',()=>change(next=>next.zones=next.zones.filter(item=>item!==zone)),
        {'aria-label':'Remove '+zoneName(zone)}));
      body.append(line);
    }
    panel.append(body);
  }
  function addZone() {
    const search=input('Search cities or time zones','search','',{placeholder:'Search city or region'});
    const results=node('div',{className:'app-list zone-results'});
    const dialog=node('dialog',{className:'system-dialog',attrs:{'aria-label':'Add city'}});
    const local=Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    dialog.append(node('div',{className:'app-stack'},title('Add city'),search,results,button('Close',()=>dialog.close())));
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    host.append(dialog);
    const update=()=>{
      const terms=tidy(search.value.trim()).split(/\s+/).filter(Boolean);
      const common=['Europe/London','America/New_York','Asia/Tokyo','America/Los_Angeles','Australia/Sydney','Pacific/Auckland','Asia/Singapore','UTC'];
      const source=terms.length?keyedZones:common.map(zone=>keyedZones.find(item=>item.zone===zone)).filter(Boolean);
      results.replaceChildren();
      for (const {zone,name} of source.filter(item=>item.zone!==local&&!state.zones.includes(item.zone)&&terms.every(term=>item.terms.includes(term))).slice(0,60)) {
        const choose=button('',()=>{
          dialog.close();
          change(next=>{if(!next.zones.includes(zone))next.zones.push(zone);});
        },{class:'list-choice'});
        choose.append(node('strong',{text:name}),node('small',{text:zoneRegion(zone)}));
        results.append(choose);
      }
      if (!results.children.length) results.append(text('No matching cities or time zones.'));
    };
    search.addEventListener('input',update); update(); dialog.showModal(); search.focus();
  }

  function showAlarms() {
    const body=node('section',{className:'app-section app-stack'});
    body.append(row(title('Alarms'),button('Add alarm',()=>editAlarm(),{class:'app-primary'})),availability(),alertTools());
    if(!state.alarms.length)body.append(text('No alarms set.'));
    for(const alarm of state.alarms) {
      const time=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(new Date('2000-01-01T'+alarm.time));
      const schedule=alarm.days.length ? alarm.days.map(day=>weekdays[day]).join(', ') : 'Once';
      const toggle=input('Enable '+alarm.label,'checkbox');
      toggle.checked=alarm.enabled;
      toggle.addEventListener('change',()=>{
        if(toggle.checked) void unlockAudio();
        change(next=>{
          const item=next.alarms.find(item=>item.id===alarm.id);
          item.enabled=toggle.checked; item.next=item.enabled?alarmNext(item):null;
        });
      });
      const info=node('div',{},node('strong',{text:time,className:'clock-reading'}),text(alarm.label+' · '+schedule));
      body.append(node('div',{className:'clock-line'},info,
        row(field('Enabled',toggle),button('Edit',()=>editAlarm(alarm),{'aria-label':'Edit '+alarm.label}),
          button('Delete',()=>confirmAction(host,'Delete alarm?',alarm.label,()=>change(next=>next.alarms=next.alarms.filter(item=>item.id!==alarm.id))),{'aria-label':'Delete '+alarm.label}))));
    }
    panel.append(body);
  }
  function editAlarm(alarm) {
    const name=input('Alarm label','text',alarm?.label??'',{maxlength:100,placeholder:'Alarm'});
    const time=input('Alarm time','time',alarm?.time??'07:00',{required:true});
    const sound=getSound(alarm?.sound??'chime');
    const group=node('fieldset',{className:'repeat-days'},node('legend',{text:'Repeat on'}));
    for (const [n,day] of weekdays.entries()) {
      const box=input(day,'checkbox',String(n));
      box.checked=alarm?.days?.includes(n)??false;
      group.append(field(day,box));
    }
    const form=modal(host,alarm?'Edit alarm':'New alarm',()=>{
      const enabled=alarm?.enabled??true;
      const record={id:alarm?.id??id(),label:name.value.trim()||'Alarm',time:time.value,sound:sound.value,
        days:[...group.querySelectorAll('input:checked')].map(box=>Number(box.value)),enabled};
      record.next=enabled?alarmNext(record):null;
      void unlockAudio();
      change(next=>{ next.alarms=next.alarms.filter(item=>item.id!==record.id); next.alarms.push(record); },false);
      form.dialog.addEventListener('close',render,{once:true});
    });
    form.body.append(field('Time',time),field('Label',name),group,field('Sound',sound),demoSound(sound),availability());
    form.open();
  }

  function showStopwatch() {
    const stopped=state.stopwatch.started==null;
    const display=node('output',{className:'stopwatch-display',attrs:{'aria-label':'Stopwatch elapsed'}});
    tickElements.push(now=>display.textContent=clockString(elapsed(state.stopwatch,now),true));
    const start=button(stopped?(state.stopwatch.elapsed?'Resume':'Start'):'Pause',()=>change(next=>{
      const watch=next.stopwatch, now=Date.now();
      if(watch.started==null)watch.started=now;
      else {watch.elapsed=elapsed(watch,now);watch.started=null;}
    }),{class:'app-primary'});
    const lap=button('Lap',()=>change(next=>{
      const watch=next.stopwatch;
      const total=elapsed(watch);
      watch.laps.push({total,split:total-(watch.laps.at(-1)?.total??0)});
    }),{disabled:stopped});
    const reset=button('Reset',()=>change(next=>next.stopwatch=structuredClone(clockDefaults.stopwatch)),
      {disabled:stopped&&!state.stopwatch.elapsed&&!state.stopwatch.laps.length});
    const body=node('section',{className:'app-section app-stack stopwatch'},display,row(start,lap,reset));
    for(let i=state.stopwatch.laps.length-1;i>=0;i--) {
      const item=state.stopwatch.laps[i];
      body.append(node('div',{className:'clock-line lap-line'},node('b',{text:'Lap '+(i+1)}),
        node('span',{text:clockString(item.split,true)}),text('Total '+clockString(item.total,true))));
    }
    panel.append(body);
  }

  function showTimers() {
    const body=node('section',{className:'app-section app-stack'});
    body.append(row(title('Timers'),button('New timer',()=>editTimer(),{class:'app-primary'})),availability(),alertTools());
    if(!state.timers.length)body.append(text('No timers yet.'));
    for(const timer of state.timers) {
      const display=node('output',{className:'clock-reading',attrs:{'aria-label':timer.label+' countdown'}});
      tickElements.push(now=>display.textContent=clockString(remaining(timer,now)));
      const playing=timer.deadline!=null;
      const runner=button(playing?'Pause':timer.finished?'Start again':timer.remaining===timer.duration?'Start':'Resume',()=>{
        void unlockAudio();
        change(next=>{
          const current=next.timers.find(item=>item.id===timer.id);
          if(current.deadline!=null){current.remaining=remaining(current);current.deadline=null;}
          else {if(!current.remaining)current.remaining=current.duration;current.deadline=Date.now()+current.remaining;current.finished=false;}
        });
      },{class:'app-primary'});
      const reset=button('Reset',()=>change(next=>{
        const item=next.timers.find(item=>item.id===timer.id);
        item.deadline=null; item.remaining=item.duration; item.finished=false;
      }));
      const cancel=button('Cancel timer',()=>change(next=>next.timers=next.timers.filter(item=>item.id!==timer.id)),{'aria-label':'Cancel '+timer.label});
      body.append(node('div',{className:'clock-line timer-line'},node('div',{},node('strong',{text:timer.label}),text(timer.finished?'Finished':playing?'Running':'Paused')),
        display,row(runner,reset,button('Edit',()=>editTimer(timer),{'aria-label':'Edit '+timer.label}),cancel)));
    }
    panel.append(body);
  }
  function editTimer(timer) {
    const seconds=Math.round((timer?.duration??300000)/1000);
    const hours=input('Hours','number',Math.floor(seconds/3600),{min:0,max:168,required:true});
    const minutes=input('Minutes','number',Math.floor(seconds/60)%60,{min:0,max:59,required:true});
    const secs=input('Seconds','number',seconds%60,{min:0,max:59,required:true});
    const name=input('Timer label','text',timer?.label??'',{maxlength:100,placeholder:'Timer'});
    const sound=getSound(timer?.sound??'gentle');
    const form=modal(host,timer?'Edit timer':'New timer',()=>{
      const duration=(Number(hours.value)*3600+Number(minutes.value)*60+Number(secs.value))*1000;
      if(!duration)throw Error('Enter a duration greater than zero.');
      const record={id:timer?.id??id(),label:name.value.trim()||'Timer',duration,remaining:duration,deadline:null,sound:sound.value,finished:false};
      if(!timer){record.deadline=Date.now()+duration;void unlockAudio();}
      change(next=>{
        const index=next.timers.findIndex(item=>item.id===record.id);
        if(index===-1)next.timers.push(record);
        else if(next.timers[index].duration===duration)Object.assign(next.timers[index],{label:record.label,sound:record.sound});
        else next.timers[index]=record;
      },false);
      form.dialog.addEventListener('close',render,{once:true});
    },timer?'Save':'Start timer');
    form.body.append(field('Label',name),node('div',{className:'duration-fields'},field('Hours',hours),field('Minutes',minutes),field('Seconds',secs)),field('Sound',sound),demoSound(sound));
    if (timer?.deadline) form.body.append(text('Changing the duration resets this timer.'));
    form.open();
  }

  function tickDisplay() {
    const now=Date.now();
    for(const update of tickElements)update(now);
  }
  const refresh = () => {
    const latest=readState('clock',clockDefaults);
    if(latest.tab!==runningTab || (runningTab==='timers'&&JSON.stringify(latest.timers)!==JSON.stringify(state.timers)) ||
      (runningTab==='alarms'&&JSON.stringify(latest.alarms)!==JSON.stringify(state.alarms))) {
      state=latest; render();
    }
  };
  let lastSecond=-1;
  const timer=setInterval(()=>{
    if(document.hidden)return;
    const second=Math.floor(Date.now()/1000);
    if((runningTab==='stopwatch'&&state.stopwatch.started!=null)||second!==lastSecond)tickDisplay();
    lastSecond=second;
  },50);
  const onVisibility=()=>{if(!document.hidden){refresh();tickDisplay();}};
  window.addEventListener('kyos-data',eventHandler);
  window.addEventListener('storage',refresh);
  document.addEventListener('visibilitychange',onVisibility);
  function eventHandler(event) {
    if(event.detail==='clock'&&!host.querySelector('dialog[open]'))
      queueMicrotask(()=>{ if (host.isConnected) refresh(); });
  }
  render();
  return ()=>{
    clearInterval(timer);window.removeEventListener('kyos-data',eventHandler);window.removeEventListener('storage',refresh);
    document.removeEventListener('visibilitychange',onVisibility);
  };
}
