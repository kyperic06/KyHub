import {button,confirmAction,download,field,id,input,modal,node,readState,row,saveName,select,statusLine,tabs,text,title,writeState} from './app-kit.mjs';
import {addDays,calendarDefaults,dateAt,dateKey,dateTimeKey,exportCalendar,importCalendar,mergeImport,monday,newUid,occurrences,pad,recurrenceRule,updateImported} from './calendar-model.mjs';
import {requestNotifications,unlockAudio} from './system-alerts.mjs';

const views=[['day','Day'],['week','Week'],['month','Month'],['year','Year']];
const frequencies=[['','Never'],['DAILY','Daily'],['WEEKLY','Weekly'],['MONTHLY','Monthly'],['YEARLY','Yearly']];
const reminders=[['','None'],['0','At start time'],['5','5 minutes before'],['10','10 minutes before'],['15','15 minutes before'],
  ['30','30 minutes before'],['60','1 hour before'],['1440','1 day before'],['10080','1 week before']];
const days=['MO','TU','WE','TH','FR','SA','SU'];
const weekdayNames=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const monthName=new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric'});
const monthShort=new Intl.DateTimeFormat(undefined,{month:'short'});
const dayName=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
const dayShort=new Intl.DateTimeFormat(undefined,{weekday:'short',day:'numeric'});
const eventTime=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const dayRange=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'});
const cleanSearch = value => value.toLocaleLowerCase();

function bounds(date,view) {
  if(view==='day')return [date,addDays(date,1)];
  if(view==='week') {const start=monday(date);return [start,addDays(start,7)];}
  if(view==='year')return [new Date(date.getFullYear(),0,1),new Date(date.getFullYear()+1,0,1)];
  const start=monday(new Date(date.getFullYear(),date.getMonth(),1));
  return [start,addDays(start,42)];
}

function dayEvents(items) {
  const buckets=new Map();
  return day=>{
    const key=dateKey(day);
    if(!buckets.has(key)) {
      const end=addDays(day,1);
      buckets.set(key,items.filter(item=>item.start<end&&(item.end>day||item.start>=day)));
    }
    return buckets.get(key);
  };
}
const labelOf = event => event.title || 'Untitled event';
const clockLabel = instant => eventTime.format(instant);
const makeDate = instant => dateAt(dateKey(instant));

export function mount(host) {
  host.classList.add('app-stack','ky-calendar');
  const status=statusLine();
  const navigation=node('div',{className:'app-stack'});
  const surface=node('div',{className:'app-stack'});
  const side=node('aside',{className:'app-section app-stack calendar-sidebar'});
  const search=input('Search events','search','',{placeholder:'Search events'});
  let state=readState('calendar',calendarDefaults);
  let selected=state.date?dateAt(state.date):makeDate(new Date());
  let importingCalendar='';
  const picker=input('Import calendar file','file','',{accept:'.ics,text/calendar',hidden:true});
  picker.addEventListener('change',async()=>{
    const file=picker.files?.[0]; picker.value='';
    if(!file)return;
    try {
      const content = await file.text();
      const imported=importCalendar(content,importingCalendar);
      save(next=>mergeImport(next,imported));
      status.textContent='Imported '+imported.events.length+' event records'+(imported.skipped?' · '+imported.skipped+' could not be read.':'.');
    } catch(error) { status.textContent=error.message; }
  });
  const body=node('div',{className:'calendar-layout'},side,surface);
  host.append(navigation,body,status,picker);
  search.addEventListener('input',drawSurface);

  function save(change) {
    const next=readState('calendar',calendarDefaults);
    change(next);
    if(!writeState('calendar',next))throw Error('The calendar could not be saved in this browser.');
    state=next;
    render();
  }

  function jump(date,view=state.view) {
    selected=makeDate(date);
    search.value='';
    save(next=>{ next.date=dateKey(selected);next.view=view; });
  }
  function move(direction) {
    const y=selected.getFullYear(),m=selected.getMonth(),d=selected.getDate();
    if(state.view==='year'){jump(new Date(y+direction,m,1));return;}
    if(state.view==='month'){
      const first=new Date(y,m+direction,1);
      first.setDate(Math.min(d,new Date(first.getFullYear(),first.getMonth()+1,0).getDate()));
      jump(first);
      return;
    }
    jump(addDays(selected,direction*(state.view==='week'?7:1)));
  }

  function render() {
    const [start,end]=bounds(selected,state.view);
    const heading=state.view==='year'?String(selected.getFullYear()):state.view==='month'?monthName.format(selected):
      state.view==='day'?dayName.format(selected):dayRange.formatRange?.(start,addDays(end,-1))??dayRange.format(start)+' – '+dayRange.format(addDays(end,-1));
    const go=input('Go to date','date',dateKey(selected));
    go.addEventListener('change',()=>{if(go.value)jump(dateAt(go.value));});
    navigation.replaceChildren(row(button('New event',()=>eventEditor(),{class:'app-primary'}),search),
      tabs(views,state.view,view=>jump(selected,view),'Calendar view'),
      row(button('‹',()=>move(-1),{'aria-label':'Previous '+state.view}),button('Today',()=>jump(new Date())),
        button('›',()=>move(1),{'aria-label':'Next '+state.view}),title(heading),go));
    drawCalendars();drawSurface();
  }
  const colorFor=event=>state.calendars.find(item=>item.id===event.calendar)?.color??'#bf9de7';
  function drawCalendars() {
    side.replaceChildren(title('Calendars'));
    for (const calendar of state.calendars) {
      const control=input('Show '+calendar.name,'checkbox');
      control.checked=calendar.visible;
      control.addEventListener('change',()=>save(next=>next.calendars.find(item=>item.id===calendar.id).visible=control.checked));
      const name=node('span',{className:'calendar-name',text:calendar.name});
      name.style.setProperty('--event-colour',calendar.color);
      const line=node('label',{className:'calendar-toggle'},control,name);
      side.append(row(line,button('Edit',()=>calendarEditor(calendar),{'aria-label':'Edit calendar '+calendar.name})));
    }
    side.append(button('Add calendar',()=>calendarEditor()),button('Import .ics',importDialog),
      button('Export .ics',exportDialog),button('Enable notifications',async()=>{
        const [message]=await Promise.all([requestNotifications(),unlockAudio()]);
        status.textContent=message;
      }),button('Enable reminder sound',async()=>{status.textContent=await unlockAudio()?'Reminder sound enabled for this session.':'Audio is unavailable in this browser session.';}),
      text('Reminders work while KyOS can run. Keep the page open for alerts. Refreshing or clearing browser data can affect pending notifications.'));
  }

  function calendarEditor(calendar) {
    const name=input('Calendar name','text',calendar?.name??'',{required:true,maxlength:75});
    const color=input('Calendar colour','color',calendar?.color??'#bd78ff');
    const form=modal(host,calendar?'Edit calendar':'New calendar',()=>{
      const value=name.value.trim();
      if(!value)throw Error('Enter a calendar name.');
      save(next=>{
        if(calendar)Object.assign(next.calendars.find(item=>item.id===calendar.id),{name:value,color:color.value});
        else next.calendars.push({id:id(),name:value,color:color.value,visible:true});
      });
    });
    form.body.append(field('Name',name),field('Colour',color));
    if(calendar&&state.calendars.length>1)form.body.append(button('Delete calendar',()=>{
      form.dialog.close();
      confirmAction(host,'Delete '+calendar.name+'?', 'All events in this calendar will be deleted.',()=>{
        save(next=>{
          next.calendars=next.calendars.filter(item=>item.id!==calendar.id);
          next.events=next.events.filter(item=>item.calendar!==calendar.id);
        });
      });
    },{'data-danger':true}));
    form.open();
  }

  function importDialog() {
    const selectCalendar=select('Import into calendar',state.calendars.map(item=>[item.id,item.name]));
    const form=modal(host,'Import calendar',()=>{
      importingCalendar=selectCalendar.value;
      picker.click();
    },'Choose .ics file');
    form.body.append(field('Calendar',selectCalendar),text('Import an iCalendar file into the selected calendar. Matching event IDs are updated.'));
    form.open();
  }
  function exportDialog() {
    const choice=select('Calendar to export',[['all','All calendars'],...state.calendars.map(item=>[item.id,item.name])]);
    const form=modal(host,'Export calendar',()=>{
      const name=state.calendars.find(item=>item.id===choice.value)?.name??'KyOS calendars';
      download(exportCalendar(state,choice.value),saveName(name,'ics'),'text/calendar;charset=utf-8');
    },'Download .ics');
    form.body.append(field('Calendar',choice));
    form.open();
  }

  function drawSurface() {
    const term=cleanSearch(search.value.trim());
    surface.replaceChildren();
    if(term) {
      const matching=state.events.filter(event=>!event.cancelled&&cleanSearch([event.title,event.location,event.description,
        state.calendars.find(item=>item.id===event.calendar)?.name].join(' ')).includes(term));
      const results=node('section',{className:'app-section app-stack'},title('Search results'));
      if(!matching.length)results.append(text('No matching events.'));
      for(const event of matching.sort((a,b)=>a.start.localeCompare(b.start))) {
        const calendar=state.calendars.find(item=>item.id===event.calendar);
        const at=event.allDay?dateAt:value=>new Date(value);
        const result=eventButton({event,start:at(event.start),end:at(event.end)},false);
        result.append(node('small',{text:event.start.slice(0,10)+' · '+(calendar?.name??'')}));
        results.append(result);
      }
      surface.append(results);
      return;
    }
    const [start,end]=bounds(selected,state.view);
    const {items,limited}=occurrences(state,start,end);
    const getEvents=dayEvents(items);
    if(limited)surface.append(text('Some complex repeating events could not be fully displayed in this range. Try a shorter or earlier date range.'));
    if(state.view==='year')drawYear(getEvents);
    else if(state.view==='month')drawMonth(start,getEvents);
    else drawSchedule(start,getEvents,state.view==='week'?7:1);
  }

  function eventButton(item,showTime=true) {
    const event=item.event;
    const time=event.allDay?'':clockLabel(item.start)+' ';
    const target=button((showTime?time:'')+labelOf(event),()=>eventDetails(item),
      {class:'calendar-event','aria-label':labelOf(event)+(time?' at '+time.trim():'')});
    target.style.setProperty('--event-colour',colorFor(event));
    return target;
  }

  function drawMonth(start,getEvents) {
    const grid=node('section',{className:'month-grid',attrs:{'aria-label':'Month calendar'}});
    for(const label of weekdayNames)grid.append(node('span',{text:label,className:'month-weekday'}));
    for(let i=0;i<42;i++){
      const day=addDays(start,i),key=dateKey(day),events=getEvents(day);
      const cell=node('div',{className:'month-cell'+(day.getMonth()!==selected.getMonth()?' out-of-month':'')});
      const heading=button(String(day.getDate()),()=>jump(day,'day'),
        {class:'month-date','aria-label':dayName.format(day),'aria-current':key===dateKey(new Date())?'date':null});
      cell.append(heading);
      for(const event of events.slice(0,3))cell.append(eventButton(event,false));
      if(events.length>3)cell.append(button('+'+(events.length-3),()=>jump(day,'day'),{'aria-label':'Show all events for '+dayName.format(day),class:'calendar-more'}));
      grid.append(cell);
    }
    surface.append(grid);
  }

  function drawYear(getEvents) {
    const grid=node('section',{className:'year-grid'});
    for(let m=0;m<12;m++){
      const first=new Date(selected.getFullYear(),m,1), start=monday(first);
      const card=node('div',{className:'app-section mini-month'});
      card.append(button(monthShort.format(first),()=>jump(first,'month'),{class:'mini-heading','aria-label':monthName.format(first)}));
      const dates=node('div',{className:'mini-dates'});
      for(const day of weekdayNames)dates.append(node('span',{text:day.slice(0,1),className:'app-muted'}));
      for(let d=0;d<42;d++){
        const date=addDays(start,d);
        if(date.getMonth()!==m)dates.append(node('span'));
        else {
          const count=getEvents(date).length;
          dates.append(button(String(date.getDate()),()=>jump(date,'day'),{class:count?'mini-event-day':'',
            'aria-label':dayName.format(date)+(count?', '+count+' events':''),'aria-current':dateKey(date)===dateKey(new Date())?'date':null}));
        }
      }
      card.append(dates);grid.append(card);
    }
    surface.append(grid);
  }

  function drawSchedule(start,getEvents,numberOfDays) {
    const container=node('section',{className:'schedule-scroll',attrs:{'aria-label':numberOfDays===1?'Day schedule':'Week schedule',tabindex:0}});
    const week=node('div',{className:'schedule'});
    week.style.setProperty('--day-count',String(numberOfDays));
    const allDay=node('div',{className:'schedule-head'});
    const times=node('div',{className:'schedule-hours'});
    allDay.append(node('span',{text:'All day',className:'hour-gutter'}));
    const gutter=node('div',{className:'hour-gutter'});
    for(let hour=0;hour<24;hour++)gutter.append(node('div',{text:pad(hour)+':00',className:'hour-mark'}));
    times.append(gutter);
    for(let i=0;i<numberOfDays;i++) {
      const day=addDays(start,i),events=getEvents(day),head=node('div',{className:'schedule-day-head'});
      head.append(button(dayShort.format(day),()=>jump(day,'day'),{'aria-label':dayName.format(day)}));
      for(const item of events.filter(item=>item.event.allDay))head.append(eventButton(item,false));
      allDay.append(head);
      const lane=node('div',{className:'hour-lane'});
      for(let hour=0;hour<24;hour++){
        const time=new Date(day);time.setHours(hour);
        lane.append(button('',()=>eventEditor(null,time),{class:'hour-slot','aria-label':'Add event '+dayShort.format(day)+' '+pad(hour)+':00'}));
      }
      const startOfDay=day.getTime(), nextDay=addDays(day,1).getTime();
      const mins=instant=>instant.getHours()*60+instant.getMinutes()+instant.getSeconds()/60;
      const slots=events.filter(item=>!item.event.allDay).map(item=>({
        item,top:item.start.getTime()<=startOfDay?0:mins(item.start),
        bottom:item.end.getTime()>=nextDay?1440:mins(item.end),
      }));
      placeSlots(slots);
      for(const slot of slots) {
        const chip=eventButton(slot.item);
        chip.style.setProperty('--event-top',String(slot.top));
        chip.style.setProperty('--event-height',String(Math.max(36,slot.bottom-slot.top)));
        chip.style.setProperty('--event-column',String(slot.column));
        chip.style.setProperty('--event-columns',String(slot.columns));
        lane.append(chip);
      }
      times.append(lane);
    }
    week.append(allDay,times);container.append(week);surface.append(container);
  }

  function eventDetails(item) {
    const event=item.event;
    const dialog=node('dialog',{className:'system-dialog event-details',attrs:{'aria-label':'Event details'}});
    let range=event.allDay?dayName.format(makeDate(item.start)):dayName.format(item.start)+' · '+clockLabel(item.start)+' – '+clockLabel(item.end);
    if(event.allDay&&dateKey(item.start)!==dateKey(addDays(item.end,-1)))
      range+=' – '+dayName.format(addDays(item.end,-1));
    if(!event.allDay&&dateKey(item.start)!==dateKey(item.end))
      range=dayName.format(item.start)+' '+clockLabel(item.start)+' – '+dayName.format(item.end)+' '+clockLabel(item.end);
    const body=node('div',{className:'app-stack'},title(labelOf(event)),text(range),
      text(state.calendars.find(cal=>cal.id===event.calendar)?.name??''));
    if(event.location)body.append(text(event.location,'event-detail-text'));
    if(event.description)body.append(text(event.description,'event-detail-text'));
    if(event.rrule)body.append(text('Repeating event · Changes apply to the series.'));
    body.append(row(button('Close',()=>dialog.close()),button('Edit',()=>{dialog.close();eventEditor(event);}),
      button('Duplicate',()=>{dialog.close();eventEditor(event,null,true);}),
      button('Delete',()=>{dialog.close();confirmAction(host,event.rrule?'Delete event series?':'Delete event?',labelOf(event),()=>{
        save(next=>next.events=next.events.filter(row=>row.id!==event.id&&
          (!event.rrule||row.uid!==event.uid||row.calendar!==event.calendar)));
      });},{'data-danger':true})));
    dialog.append(body);host.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.showModal();
  }

  function eventEditor(previous=null,preferredStart=null,duplicate=false) {
    const now=new Date();
    const startDefault=preferredStart??new Date(selected.getFullYear(),selected.getMonth(),selected.getDate(),(now.getHours()+1)%24);
    const endDefault=new Date(startDefault.getTime()+3600000);
    const previousAllDay=previous?.allDay??false;
    const name=input('Event title','text',previous?(labelOf(previous)+(duplicate?' copy':'')):'',{required:true,maxlength:200});
    const description=node('textarea',{attrs:{'aria-label':'Description',maxlength:8000}});description.value=previous?.description??'';
    const place=input('Location','text',previous?.location??'',{maxlength:300});
    const calendar=select('Calendar',state.calendars.map(item=>[item.id,item.name]),previous?.calendar);
    const allDay=input('All-day event','checkbox');allDay.checked=previousAllDay;
    const start=input('Start',previousAllDay?'date':'datetime-local',previous?.start??dateTimeKey(startDefault),{required:true});
    const end=input('End',previousAllDay?'date':'datetime-local',previousAllDay?dateKey(addDays(dateAt(previous.end),-1)):previous?.end??dateTimeKey(endDefault),{required:true});
    allDay.addEventListener('change',()=>{
      const from=start.value,to=end.value;
      start.type=end.type=allDay.checked?'date':'datetime-local';
      start.value=allDay.checked?from.slice(0,10):from+'T09:00';
      end.value=allDay.checked?to.slice(0,10):to+'T10:00';
    });
    start.addEventListener('change',()=>{
      if(start.value&&(!end.value||end.value<start.value))
        end.value=allDay.checked?start.value:dateTimeKey(new Date(new Date(start.value).getTime()+3600000));
    });

    const rule=Object.fromEntries((previous?.rrule??'').split(';').filter(Boolean).map(token=>token.split('=')));
    const existingRepeat=Boolean(previous?.rrule||previous?.raw?.[1]?.some(prop=>prop[0]==='rdate'));
    const repeatOptions=existingRepeat?[['keep','Keep existing repeat'],...frequencies]:frequencies;
    const repeat=select('Repeat',repeatOptions,existingRepeat?'keep':'');
    const interval=input('Repeat interval','number',rule.INTERVAL??1,{min:1,max:999});
    const endMode=select('Repeat ends',[['never','Never'],['count','After a number of events'],['until','On a date']],rule.COUNT?'count':rule.UNTIL?'until':'never');
    const count=input('Number of events','number',rule.COUNT??10,{min:1,max:10000});
    const ruleUntil=rule.UNTIL?.slice(0,8);
    const until=input('Repeat end date','date',ruleUntil?ruleUntil.slice(0,4)+'-'+ruleUntil.slice(4,6)+'-'+ruleUntil.slice(6,8):
      dateKey(addDays(dateAt(previous?.start??dateTimeKey(startDefault)),30)));
    const weekDays=node('fieldset',{className:'repeat-days'},node('legend',{text:'Repeat on'}));
    for(const [i,code] of days.entries()){
      const box=input(weekdayNames[i],'checkbox',code);
      box.checked=rule.BYDAY?.split(',').includes(code)??false;
      weekDays.append(field(weekdayNames[i],box));
    }
    const countField=field('Number of events',count), untilField=field('End date',until);
    const advanced=node('div',{className:'app-stack'},field('Repeat every (interval)',interval),weekDays,field('Repeat ends',endMode),countField,untilField);
    const updateRepeat=()=>{
      advanced.hidden=!repeat.value||repeat.value==='keep';
      weekDays.hidden=repeat.value!=='WEEKLY';
      countField.hidden=endMode.value!=='count';untilField.hidden=endMode.value!=='until';
      count.required=!advanced.hidden&&!countField.hidden;count.disabled=countField.hidden||advanced.hidden;
      until.required=!advanced.hidden&&!untilField.hidden;until.disabled=untilField.hidden||advanced.hidden;
      interval.disabled=advanced.hidden;interval.required=!advanced.hidden;
    };
    repeat.addEventListener('change',updateRepeat);endMode.addEventListener('change',updateRepeat);updateRepeat();

    const reminder=select('Reminder',previous?.importedAlarm?[['keep','Keep imported alert'],...reminders]:reminders,
      previous?.importedAlarm?'keep':previous?.reminder!=null?String(previous.reminder):'');
    const form=modal(host,duplicate?'Duplicate event':previous?'Edit event':'New event',()=>{
      if(!name.value.trim())throw Error('Enter an event title.');
      if(!start.value||!end.value)throw Error('Enter a start and end.');
      if(allDay.checked?end.value<start.value:end.value<=start.value)throw Error('The end must come after the start.');
      if(!advanced.hidden&&endMode.value==='until'&&until.value<start.value.slice(0,10))
        throw Error('The repeat end date must be on or after the event start.');
      const repeatSame=repeat.value==='keep';
      const rrule=repeatSame?previous?.rrule??'':recurrenceRule({frequency:repeat.value,interval:interval.value,
        days:[...weekDays.querySelectorAll('input:checked')].map(box=>box.value),end:endMode.value,count:count.value,until:until.value,allDay:allDay.checked});
      let data={id:previous&&!duplicate?previous.id:id(),uid:previous&&!duplicate?previous.uid:newUid(),calendar:calendar.value,
        title:name.value.trim(),description:description.value.trim(),location:place.value.trim(),start:start.value,
        end:allDay.checked?dateKey(addDays(dateAt(end.value),1)):end.value,allDay:allDay.checked,rrule,
        reminder:['keep',''].includes(reminder.value)?null:Number(reminder.value),modified:Date.now()};
      if(previous?.raw&&!(duplicate&&previous.override)) data=updateImported(previous,data,repeatSame,reminder.value==='keep');
      if(data.reminder!=null||data.importedAlarm)void unlockAudio();
      if(!previous||duplicate) selected=dateAt(data.start);
      save(next=>{
        next.date=dateKey(selected);
        next.events=next.events.filter(event=>event.id!==data.id);
        if(previous&&!duplicate&&!previous.override) {
          if(data.calendar!==previous.calendar||!repeatSame) {
            next.events=next.events.filter(event=>!(event.calendar===previous.calendar&&event.uid===previous.uid&&event.override));
          }
        }
        next.events.push(data);
      });
      status.textContent=duplicate?'Event duplicated.':'Event saved.';
    },duplicate?'Duplicate':'Save');
    form.body.append(field('Title',name),field('Location',place),field('Description',description),field('Calendar',calendar),field('All-day event',allDay),
      node('div',{className:'form-pair'},field('Start',start),field('End',end)),field('Repeat',repeat),advanced,field('Reminder',reminder));
    form.open();
  }

  function storageChanged(event) {
    if(event.key!=='kyos.apps.calendar'||host.querySelector('dialog[open]'))return;
    state=readState('calendar',calendarDefaults);
    render();
  }
  window.addEventListener('storage',storageChanged);
  render();
  return ()=>window.removeEventListener('storage',storageChanged);
}

function placeSlots(slots) {
  let group=[],columns=[];
  function complete() {
    for(const item of group)item.columns=columns.length;
    group=[];columns=[];
  }
  let edge=0;
  for(const slot of slots.sort((a,b)=>a.top-b.top||b.bottom-a.bottom)) {
    if(slot.top>=edge)complete();
    const free=columns.findIndex(end=>end<=slot.top);
    slot.column=free===-1?columns.length:free;
    columns[slot.column]=Math.max(slot.top+36,slot.bottom);
    group.push(slot);
    edge=Math.max(edge,columns[slot.column]);
  }
  complete();
}
