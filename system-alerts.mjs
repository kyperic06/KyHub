import {button,node,readState,text,writeState} from './app-kit.mjs';
import {clockDefaults,clockDue} from './clock-model.mjs';

const tones={chime:[660,880,1047],pulse:[540,540,720,540],gentle:[440,554,660]};
let soundContext;
let tray;
let calendarMinute=-1;
const calendarDeliveredKey='calendar-delivered';

export async function unlockAudio() {
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return false;
  try {
    soundContext ??= new Audio();
    if (soundContext.state !== 'running') await soundContext.resume();
    return soundContext.state === 'running';
  } catch { return false; }
}
export function previewSound(sound) {
  if (!tones[sound]) return true;
  if (soundContext?.state!=='running') return false;
  for (const [index,tone] of tones[sound].entries()) {
    const at=soundContext.currentTime+index*.24;
    const oscillator=soundContext.createOscillator(), envelope=soundContext.createGain();
    oscillator.type=sound==='pulse'?'triangle':'sine';
    oscillator.frequency.value=tone;
    envelope.gain.setValueAtTime(.001,at);
    envelope.gain.exponentialRampToValueAtTime(.19,at+.035);
    envelope.gain.exponentialRampToValueAtTime(.001,at+.22);
    oscillator.connect(envelope).connect(soundContext.destination);
    oscillator.start(at); oscillator.stop(at+.23);
  }
  return true;
}

export async function requestNotifications() {
  if (!('Notification' in window)) return 'System notifications are unavailable here. KyOS can show alerts while this page is active.';
  try {
    const permission=await Notification.requestPermission();
    return permission==='granted'?'System notifications enabled where supported. Keep KyOS open.':
      permission==='denied'?'Notifications are blocked in this browser. In-app alerts remain available.':'Notification permission was skipped.';
  } catch { return 'System notifications are unavailable here. In-app alerts remain available.'; }
}

function showAlert(alert) {
  if (!tray) {
    tray=node('aside',{className:'alert-centre',attrs:{'aria-label':'KyOS alerts'}});
    document.body.append(tray);
  }
  const card=node('div',{className:'alert-card'},node('strong',{text:alert.title}),text(alert.body));
  const message=node('div',{attrs:{role:'alert'}});
  message.append(...card.childNodes);
  card.append(message,button('Dismiss',()=>card.remove()));
  tray.prepend(card);
  while (tray.children.length>5) tray.lastElementChild.remove();
  previewSound(alert.sound);
  if (typeof Notification!=='undefined' && Notification.permission==='granted') {
    void (async()=>{
      try {
        const registration=await navigator.serviceWorker?.getRegistration();
        if (registration?.active) await registration.showNotification(alert.title,{body:alert.body,tag:alert.key,icon:'./kyos-icon.svg'});
        else new Notification(alert.title,{body:alert.body,tag:alert.key});
      } catch { /* the in-app alert remains visible */ }
    })();
  }
}

async function scanCalendar(now) {
  const data=readState('calendar',null);
  if (!data?.events?.some(event=>event.reminder!=null||event.importedAlarm)) return;
  if (calendarMinute===Math.floor(now/60000)) return;
  calendarMinute=Math.floor(now/60000);
  const {calendarReminders}=await import('./calendar-model.mjs');
  const delivered=readState(calendarDeliveredKey,{});
  const last=readState('calendar-alert-scan',now-60000);
  const candidates=calendarReminders(data,Math.max(last,now-3600000),now);
  for (const alert of candidates) if (!delivered[alert.key]) {
    delivered[alert.key]=now; showAlert(alert);
  }
  for (const key of Object.keys(delivered)) if (now-delivered[key]>3*86400000) delete delivered[key];
  writeState(calendarDeliveredKey,delivered);
  writeState('calendar-alert-scan',now);
}

function scan() {
  const now=Date.now(), state=readState('clock',clockDefaults);
  const alerts=clockDue(state,now);
  if (alerts.length) {
    writeState('clock',state);
    alerts.forEach(showAlert);
  }
  void scanCalendar(now).catch(error=>console.warn('KyOS could not check calendar reminders:',error.message));
}

if (typeof window!=='undefined') {
  window.addEventListener('kyos-storage-error',()=>{
    if (!document.querySelector('#app-storage-error')) {
      const notice=node('p',{text:'Your browser could not save KyOS app data. Check available storage or browser permissions.',className:'storage-warning glass',
        attrs:{id:'app-storage-error',role:'alert'}});
      document.querySelector('main').prepend(notice);
    }
  });
  window.addEventListener('pageshow',scan);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)scan();});
  setInterval(scan,1000);
  scan();
}
