import ICAL from './ical-vendor.mjs';

export const calendarDefaults={view:'month',date:'',calendars:[{id:'personal',name:'Personal',color:'#b47aff',visible:true}],events:[],zones:[]};
export const dayMs=86400000;
export const pad = n => String(n).padStart(2,'0');
export const dateKey = date => date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
export const dateTimeKey = date => dateKey(date)+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
export const dateAt = key => new Date(key.slice(0,10)+'T00:00:00');
export function addDays(date,count) {
  const next=new Date(date);next.setDate(next.getDate()+count);return next;
}
export const monday = date => addDays(date,-((date.getDay()+6)%7));
export const newUid = () => crypto.randomUUID()+'@kyos.local';

const formatters=new Map();
export function zonedDate(time) {
  if (time.isDate) return dateAt(time.toString());
  const zone=time.timezone ?? time.zone.tzid;
  if (zone==='UTC'||zone==='floating'||time.zone!==ICAL.Timezone.localTimezone||!zone) return time.toJSDate();
  try {
    if(!formatters.has(zone))formatters.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));
    const expected=Date.UTC(time.year,time.month-1,time.day,time.hour,time.minute,time.second);
    let value=expected;
    for(let i=0;i<3;i++) {
      const parts=Object.fromEntries(formatters.get(zone).formatToParts(value).map(part=>[part.type,part.value]));
      const represented=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);
      if(represented===expected)break;
      value+=expected-represented;
    }
    return new Date(value);
  } catch { return time.toJSDate(); }
}

export function componentDate(property) {
  const time=property.getFirstValue();
  const tzid=property.getParameter('tzid');
  if(tzid && time.zone===ICAL.Timezone.localTimezone) time.timezone=tzid;
  return time;
}

function resolveDate(time,zone) {
  if(zone && time.zone===ICAL.Timezone.localTimezone && !time.isDate) {
    time.timezone=zone;
  }
  return zonedDate(time);
}

const localTime = value => ICAL.Time.fromString(value.length===16?value+':00':value);

export function recurrenceRule({frequency,interval,days,end,count,until,allDay}) {
  if (!frequency) return '';
  const pieces=['FREQ='+frequency,'INTERVAL='+interval];
  if(frequency==='WEEKLY' && days.length)pieces.push('BYDAY='+days.join(','));
  if(end==='count')pieces.push('COUNT='+count);
  if(end==='until')pieces.push('UNTIL='+until.replaceAll('-','')+(allDay?'':'T235959'));
  return pieces.join(';');
}

function alarmComponent(reminder) {
  const alarm=new ICAL.Component('valarm');
  alarm.updatePropertyWithValue('action','DISPLAY');
  alarm.updatePropertyWithValue('description','KyOS calendar reminder');
  alarm.updatePropertyWithValue('trigger',ICAL.Duration.fromSeconds(-reminder*60));
  return alarm;
}

function eventComponent(event) {
  if (event.raw) return new ICAL.Component(structuredClone(event.raw));
  const component=new ICAL.Component('vevent');
  component.updatePropertyWithValue('uid',event.uid);
  component.updatePropertyWithValue('dtstamp',ICAL.Time.fromJSDate(new Date(event.modified),true));
  component.updatePropertyWithValue('summary',event.title);
  if(event.description)component.updatePropertyWithValue('description',event.description);
  if(event.location)component.updatePropertyWithValue('location',event.location);
  component.updatePropertyWithValue('dtstart',localTime(event.start));
  component.updatePropertyWithValue('dtend',localTime(event.end));
  if(event.rrule)component.updatePropertyWithValue('rrule',ICAL.Recur.fromString(event.rrule));
  if(event.reminder!=null)component.addSubcomponent(alarmComponent(event.reminder));
  return component;
}

function parentComponent(zones) {
  const root=new ICAL.Component('vcalendar');
  root.updatePropertyWithValue('version','2.0');
  root.updatePropertyWithValue('prodid','-//KyOS//Calendar//EN');
  for(const item of zones)root.addSubcomponent(new ICAL.Component(structuredClone(item)));
  return root;
}
function registerZones(root) {
  for (const component of root.getAllSubcomponents('vtimezone')) {
    const tzid=component.getFirstPropertyValue('tzid');
    if (tzid) ICAL.TimezoneService.register(tzid,new ICAL.Timezone({component,tzid}));
  }
}
const property = (component,key) => component.getFirstPropertyValue(key);
const firstString = (component,key) => String(property(component,key)??'');
function sameDayOrNext(event) {
  if(event.allDay&&event.end<=event.start)event.end=dateKey(addDays(dateAt(event.start),1));
  if(!event.allDay&&event.end<=event.start)event.end=dateTimeKey(new Date(new Date(event.start).getTime()+3600000));
}

export function importCalendar(source,calendar) {
  if (typeof source!=='string' || !source.includes('BEGIN:VCALENDAR')) throw Error('Choose a valid .ics calendar file.');
  const parsed=ICAL.parse(source);
  const root=new ICAL.Component(parsed);
  if(root.name!=='vcalendar')throw Error('The file does not contain a calendar.');
  registerZones(root);
  const events=[];
  const zones=root.getAllSubcomponents('vtimezone').map(component=>component.toJSON());
  let skipped=0;
  for(const component of root.getAllSubcomponents('vevent')) {
    try {
      const item=new ICAL.Event(component);
      const start=componentDate(component.getFirstProperty('dtstart'));
      const endProperty=component.getFirstProperty('dtend');
      const end=endProperty?componentDate(endProperty):item.endDate;
      const allDay=start.isDate;
      const tzid=component.getFirstProperty('dtstart').getParameter('tzid');
      const rule=property(component,'rrule');
      const event={id:crypto.randomUUID(),uid:item.uid||newUid(),calendar,title:item.summary||'Untitled event',
        description:item.description||'',location:item.location||'',allDay,start:allDay?dateKey(zonedDate(start)):dateTimeKey(zonedDate(start)),
        end:allDay?dateKey(resolveDate(end,tzid)):dateTimeKey(resolveDate(end,tzid)),rrule:rule?.toString()??'',
        reminder:null,importedAlarm:Boolean(component.getFirstSubcomponent('valarm')),override:component.hasProperty('recurrence-id'),
        overrideKey:component.hasProperty('recurrence-id')?firstString(component,'recurrence-id'):'',cancelled:firstString(component,'status')==='CANCELLED',
        raw:component.toJSON(),modified:Date.now()};
      sameDayOrNext(event);
      events.push(event);
    } catch { skipped++; }
  }
  if (!events.length) throw Error('No readable events were found in this calendar.');
  return {events,zones,skipped};
}

export function mergeImport(state,data) {
  const key=event=>[event.calendar,event.uid,event.overrideKey??''].join('|');
  const known=new Map(state.events.map(event=>[key(event),event]));
  for(const incoming of data.events) {
    const existing=known.get(key(incoming));
    known.set(key(incoming),existing?{...incoming,id:existing.id}:incoming);
  }
  state.events=[...known.values()];
  const zones=new Map(state.zones.map(zone=>[new ICAL.Component(zone).getFirstPropertyValue('tzid'),zone]));
  for(const zone of data.zones)zones.set(new ICAL.Component(zone).getFirstPropertyValue('tzid'),zone);
  state.zones=[...zones.values()];
}

export function exportCalendar(data,calendarId='all') {
  const root=parentComponent(data.zones);
  const calendar=data.calendars.find(item=>item.id===calendarId);
  if(calendar)root.updatePropertyWithValue('x-wr-calname',calendar.name);
  for(const event of data.events) if(calendarId==='all'||event.calendar===calendarId)root.addSubcomponent(eventComponent(event));
  return root.toString()+'\r\n';
}

export function updateImported(previous,event,keepRecurrence,keepReminder) {
  if(!previous?.raw)return event;
  const component=eventComponent(previous);
  component.updatePropertyWithValue('uid',event.uid);
  component.updatePropertyWithValue('summary',event.title);
  component.updatePropertyWithValue('description',event.description);
  component.updatePropertyWithValue('location',event.location);
  component.updatePropertyWithValue('dtstamp',ICAL.Time.fromJSDate(new Date(event.modified),true));
  if(previous.start!==event.start||previous.end!==event.end||previous.allDay!==event.allDay) {
    component.removeAllProperties('dtstart');
    component.removeAllProperties('dtend');
    component.removeAllProperties('duration');
    component.updatePropertyWithValue('dtstart',localTime(event.start));
    component.updatePropertyWithValue('dtend',localTime(event.end));
  }
  if(!keepRecurrence) {
    for(const field of ['rrule','rdate','exdate','exrule'])component.removeAllProperties(field);
    if(event.rrule)component.updatePropertyWithValue('rrule',ICAL.Recur.fromString(event.rrule));
  }
  if(!keepReminder) {
    component.removeAllSubcomponents('valarm');
    if(event.reminder!=null)component.addSubcomponent(alarmComponent(event.reminder));
  }
  return {...event,raw:component.toJSON(),importedAlarm:keepReminder&&previous.importedAlarm,
    override:previous.override,overrideKey:previous.overrideKey,cancelled:previous.cancelled};
}

let lastState,lastComponents;
function components(state) {
  if(lastState===state)return lastComponents;
  const parent=parentComponent(state.zones);
  registerZones(parent);
  const records=new Map();
  for(const record of state.events) {
    try {
      const component=eventComponent(record);
      parent.addSubcomponent(component);
      records.set(record.id,{component,item:new ICAL.Event(component),record});
    }catch{ /* malformed event is skipped */ }
  }
  const exceptions=new Map();
  for(const entry of records.values()) {
    if(entry.record.override) {
      const key=entry.record.calendar+'|'+entry.record.uid;
      if(!exceptions.has(key))exceptions.set(key,[]);
      exceptions.get(key).push(entry);
    }
  }
  lastState=state;
  lastComponents={records,exceptions};
  return lastComponents;
}

function endOfOccurrence(start,end,zone,allDay) {
  const finish=resolveDate(end,zone);
  return allDay && finish<=start?addDays(start,1):finish;
}

export function occurrences(state,from,to,includeHidden=false) {
  const activeCalendars=new Set(state.calendars.filter(calendar=>calendar.visible||includeHidden).map(calendar=>calendar.id));
  const {records,exceptions}=components(state);
  const results=[];
  let limited=false;
  const seen=new Set();
  function append(entry,start,end) {
    const record=entry.record;
    if(record.cancelled)return;
    const zone=entry.component.getFirstProperty('dtstart').getParameter('tzid');
    const begin=resolveDate(start,zone), finish=endOfOccurrence(begin,end,zone,record.allDay);
    const key=record.id+':'+begin.getTime();
    if(!seen.has(key)&&begin<to&&(finish>from||begin>=from)) {
      seen.add(key);
      results.push({key,event:record,start:begin,end:finish});
    }
  }
  for (const entry of records.values()) {
    const {item,component,record}=entry;
    if(record.cancelled||!activeCalendars.has(record.calendar))continue;
    try {
      const key=record.calendar+'|'+record.uid, zone=component.getFirstProperty('dtstart').getParameter('tzid');
      if(!record.override&&item.isRecurring()) {
        for(const exception of exceptions.get(key)??[]) item.relateException(exception.item);
        const dtstart=componentDate(component.getFirstProperty('dtstart'));
        const iterator=item.iterator(dtstart);
        for(let j=0;j<30000;j++) {
          const point=iterator.next();
          if(!point||resolveDate(point,zone)>=to)break;
          const details=item.getOccurrenceDetails(point);
          const match=details.item===item?entry:(exceptions.get(key)??[]).find(other=>other.item===details.item);
          if(match)append(match,details.startDate,details.endDate);
          if(j===29999)limited=true;
        }
      } else {
        // Include exceptions moved into this window from an original date outside it.
        append(entry,componentDate(component.getFirstProperty('dtstart')),item.endDate);
      }
    } catch { limited=true; }
  }
  const sorted=results.sort((a,b)=>a.start-b.start||a.event.title.localeCompare(b.event.title));
  return {items:sorted,limited};
}

export function calendarReminders(state,from,now) {
  const {records}=components(state);
  const offsets=new Map();
  const absolute=[];
  let earliest=0,latest=0;
  for(const {record,component} of records.values()) {
    if(record.cancelled)continue;
    const rules=[];
    for(const reminder of component.getAllSubcomponents('valarm')) {
      const trigger=property(reminder,'trigger');
      if(trigger instanceof ICAL.Duration) {
        const offset=trigger.toSeconds()*1000;
        const relatesToEnd=reminder.getFirstProperty('trigger').getParameter('related')==='END';
        if(Math.abs(offset)>31*dayMs)continue;
        rules.push({offset,relatesToEnd});
        earliest=Math.min(earliest,offset); latest=Math.max(latest,offset);
      } else if(trigger instanceof ICAL.Time) absolute.push({date:zonedDate(trigger),record});
    }
    if(rules.length)offsets.set(record.id,rules);
  }
  const found=absolute.filter(item=>item.date.getTime()>from&&item.date.getTime()<=now).map(({date,record})=>
    ({key:'event-'+record.id+'-'+date.getTime(),title:'Event reminder',body:record.title,sound:'chime'}));
  if(offsets.size) {
    const {items}=occurrences(state,new Date(from-latest),new Date(now-earliest+1),true);
    for(const item of items) for(const rule of offsets.get(item.event.id)??[]) {
      const due=(rule.relatesToEnd?item.end:item.start).getTime()+rule.offset;
      if(due>from&&due<=now)found.push({key:'event-'+item.key+'-'+due,title:'Event reminder',
        body:item.event.title+(item.event.location?' · '+item.event.location:''),sound:'chime'});
    }
  }
  return found;
}
