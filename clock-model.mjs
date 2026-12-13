export const clockDefaults = {tab:'world',zones:[],alarms:[],timers:[],stopwatch:{elapsed:0,started:null,laps:[]}};
export const sounds=[['chime','Chime'],['pulse','Pulse'],['gentle','Gentle'],['silent','Silent']];
export const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
export const announcedLimit=6*3600000;

export function alarmNext(alarm, now = Date.now()) {
  const [hour,minute]=alarm.time.split(':').map(Number);
  const date=new Date(now);
  date.setHours(hour,minute,0,0);
  for (let j=0;j<=7;j++) {
    if (date.getTime()>now && (!alarm.days.length||alarm.days.includes(date.getDay()))) return date.getTime();
    date.setDate(date.getDate()+1);
    date.setHours(hour,minute,0,0);
  }
  return null;
}

export const remaining = (timer,now=Date.now()) => Math.max(0,timer.deadline == null ? timer.remaining : timer.deadline-now);
export const elapsed = (watch,now=Date.now()) => watch.elapsed+(watch.started == null ? 0 : Math.max(0,now-watch.started));

export function clockString(ms, precision=false) {
  const total=precision?Math.floor(Math.max(0,ms)/1000):Math.ceil(Math.max(0,ms)/1000);
  const hours=Math.floor(total/3600), minutes=Math.floor(total/60)%60, seconds=total%60;
  const pad=n=>String(n).padStart(2,'0');
  return (hours?pad(hours)+':':'')+pad(minutes)+':'+pad(seconds) +(precision?'.'+pad(Math.floor(ms/10)%100):'');
}

export function clockDue(state, now=Date.now()) {
  const due=[];
  for (const timer of state.timers) {
    if (timer.deadline == null || timer.deadline>now) continue;
    const deadline=timer.deadline;
    timer.deadline=null; timer.remaining=0; timer.finished=true;
    due.push({key:'timer-'+timer.id+'-'+deadline,title:'Timer complete',body:timer.label,sound:timer.sound});
  }
  for (const alarm of state.alarms) {
    if (!alarm.enabled || alarm.next == null || alarm.next>now) continue;
    const deadline=alarm.next;
    if (alarm.days.length) alarm.next=alarmNext(alarm,now);
    else { alarm.enabled=false; alarm.next=null; }
    if(now-deadline<announcedLimit) due.push({key:'alarm-'+alarm.id+'-'+deadline,title:'Alarm',body:alarm.label,sound:alarm.sound});
    else due.push({key:'missed-'+alarm.id+'-'+deadline,title:'Missed alarm',body:alarm.label,sound:'silent'});
  }
  return due;
}
