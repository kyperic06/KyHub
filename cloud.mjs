import {addRun, gameNames, modes, milestones} from './arcade.mjs?v=8';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {collection, doc, getDocFromServer, getDoc, getDocs, getFirestore, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, Timestamp, where, writeBatch} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyB5VV5H609AKuO6SnORj3KBiQxOg5nsKGo',
  authDomain: 'kyhub-bed77.firebaseapp.com',
  projectId: 'kyhub-bed77',
  appId: '1:544514314092:web:4e998883716c7ce3bb6d49',
});
const auth = getAuth(app);
const db = getFirestore(app);

export function connectAccount(button, label, onProgress) {
  let stop = () => {};
  let generation = 0;
  let stopStatus = () => {};
  let signedOutMessage;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if (auth.currentUser) await signOut(auth);
      else await signInWithPopup(auth,new GoogleAuthProvider());
    } catch {
      label.textContent = 'Google sign-in is unavailable. Try again.';
    } finally {
      button.disabled = false;
    }
  });
  onAuthStateChanged(auth, async user => {
    const version = ++generation;
    stop();
    stopStatus();
    button.disabled = false;
    button.textContent = user ? 'Sign out' : 'Sign in with Google';
    label.textContent = user ? 'Connecting to cloud saves…' : signedOutMessage ?? 'Sign in with Google to save progress. Guest rounds are unsaved.';
    if (!user) signedOutMessage = undefined;
    onProgress(user ? {} : null,user?.uid ?? null);
    if (!user) return;
    const session = await user.getIdTokenResult().catch(() => null);
    if (version !== generation || !session) return;
    const signedInAt = Date.parse(session.authTime);
    stopStatus = onSnapshot(doc(db,'accountStatus',user.uid), snapshot => {
      if (version !== generation) return;
      const data = snapshot.data();
      const until = data?.until?.toMillis();
      const banned = data?.banned && (!until || until > Date.now());
      if (banned || (data?.resetAt && data.resetAt.toMillis() >= signedInAt)) {
        signedOutMessage = banned ? 'This account is banned from KyHub.' + (until ? ' Ban ends ' + new Date(until).toLocaleString() + '.' : '') :
          'Your progress was reset. Sign in to start again.';
        signOut(auth).catch(() => {});
      }
    }, () => {});
    stop = onSnapshot(doc(db,'progress',user.uid),snapshot => {
      if (version !== generation) return;
      label.textContent = snapshot.metadata.fromCache ? 'Cloud saves unavailable offline' : 'Cloud saves connected';
      onProgress(snapshot.data() ?? {},user.uid);
    }, () => {
      if (version === generation) label.textContent = 'Cloud saves unavailable';
    });
  });
}

export async function savePersonalBest(game, score, expectedUid) {
  const user = auth.currentUser;
  if (!user || user.uid !== expectedUid) return;
  const path = doc(db,'progress',user.uid);
  await runTransaction(db,async transaction => {
    if (auth.currentUser?.uid !== user.uid) return;
    const snapshot = await transaction.get(path);
    const best = snapshot.data()?.best ?? {};
    const previous = best[game];
    if (previous === undefined || (game === 'memory' ? score < previous : score > previous)) {
      transaction.set(path,{best:{...best,[game]:score}},{merge:true});
    }
  });
}

export async function saveRun(run, expectedUid) {
  if (auth.currentUser?.uid !== expectedUid) throw Error('Sign in to save progress');
  const path = doc(db,'progress',expectedUid);
  return runTransaction(db,async transaction => {
    if (auth.currentUser?.uid !== expectedUid) throw Error('Account changed');
    const snapshot = await transaction.get(path);
    const current = snapshot.data() ?? {};
    const updated = addRun(current,run);
    if (updated !== current) transaction.set(path,updated);
    return updated.stats?.[run.game + '_' + run.mode]?.best === run.score &&
      current.stats?.[run.game + '_' + run.mode]?.best !== run.score;
  });
}

export function connectProfile() {
  const element = id => document.getElementById(id);
  const panel = element('profile');
  const owner = element('owner-panel');
  const profileStatus = element('profile-status');
  const ownerStatus = element('owner-status');
  const profileName = element('profile-name');
  const list = element('owner-accounts');
  const next = element('owner-next');
  const player = element('owner-player');
  const history = element('owner-history');
  let selectedUid;
  const load = element('owner-load');
  let activeUid, page, unsubscribe = () => {};
  let ownerUnsubscribe = () => {};
  let generation = 0;

  onAuthStateChanged(auth, async user => {
    const version = ++generation;
    unsubscribe();
    ownerUnsubscribe();
    activeUid = user?.uid;
    panel.hidden = !user;
    owner.hidden = true;
    next.hidden = true;
    page = undefined;
    selectedUid = undefined;
    player.hidden = true;
    player.replaceChildren();
    history.hidden = true;
    history.replaceChildren();
    profileStatus.textContent = '';
    ownerStatus.textContent = '';
    list.replaceChildren();
    for (const id of ['profile-bests','profile-journal','profile-milestones','profile-activity']) element(id).replaceChildren();
    profileName.value = '';
    element('profile-email').textContent = user?.email ?? '';
    if (!user) return;
    const profile = doc(db,'privateProfiles',user.uid);
    try {
      await runTransaction(db,async tx => {
        const current = await tx.get(profile);
        if (auth.currentUser?.uid !== user.uid) return;
        tx.set(profile,{email:user.email,displayName:current.get('displayName') ??
          (user.displayName?.trim().slice(0,32) || 'Player'), lastSeen:serverTimestamp()});
      });
      const current = await getDoc(profile);
      if (version === generation) profileName.value = current.get('displayName') ?? '';
    } catch {
      if (version === generation) profileStatus.textContent = 'Profile is unavailable.';
    }
    if (version !== generation) return;
    unsubscribe = onSnapshot(doc(db,'progress',user.uid),snapshot => {
      if (version !== generation) return;
      element('profile-bests').replaceChildren(...Object.entries(gameNames).map(([game,name]) => {
        const score = snapshot.get('best')?.[game];
        const row = document.createElement('li');
        row.textContent = name + ' · ' + (score === undefined ? 'No games saved yet' : game === 'memory' ? score + ' turns' : score);
        return row;
      }));
      const {best = {}, stats = {}, journal = [], activity = {}} = snapshot.data() ?? {};
      for (const [key,modeStats] of Object.entries(stats)) {
        const [game,mode] = key.split('_');
        if (!modes[game]?.[mode]) continue;
        const row = document.createElement('li');
        const ratio = Math.round(modeStats.wins / modeStats.played * 100);
        const wins = ['tiles','cards','memory'].includes(game) ? ' · ' + ratio + '% wins' : '';
        row.textContent = gameNames[game] + ' · ' + modes[game][mode] + ' · ' + modeStats.played + ' played' +
          (modeStats.best == null ? '' : ' · Best ' + modeStats.best) + wins +
          (modeStats.fewestMoves == null ? '' : ' · Fewest winning moves ' + modeStats.fewestMoves);
        element('profile-bests').append(row);
      }
      element('profile-journal').replaceChildren(...(journal.length ? journal : [null]).map(run => {
        const row = document.createElement('li');
        row.textContent = run ? gameNames[run.game] + ' · ' + modes[run.game]?.[run.mode] + ' · ' +
          (run.won ? 'Won' : run.finished ? 'Finished' : 'Left early') + ' · ' + run.score +
          (run.mode === 'versus' ? ' pairs vs ' + run.opponent : run.game === 'memory' ? ' turns' : ' pts') + ' · ' + new Date(run.at).toLocaleDateString() : 'Your completed and played rounds will appear here.';
        return row;
      }));
      const activityPanel = element('profile-activity');
      const today = Math.floor(Date.now() / 86400000) * 86400000;
      const days = Array.from({length:30},(_, i) => {
        const date = new Date(today - (29-i)*86400000);
        return {date, counts:activity[date.toISOString().slice(0,10)] ?? {}};
      });
      const totals = days.map(({counts}) => Object.keys(gameNames).reduce((n,game) => n + (counts[game] ?? 0),0));
      const max = Math.max(1,...totals);
      const chart = document.createElement('div');
      chart.className = 'activity-chart';
      chart.setAttribute('role','img');
      chart.setAttribute('aria-label','Rounds played over the last 30 days');
      days.forEach(({date,counts},index) => {
        const bar = document.createElement('div');
        bar.className = 'activity-bar' + (counts.records ? ' record' : '');
        bar.style.setProperty('--height',Math.round(totals[index]/max*100)+'%');
        bar.title = date.toISOString().slice(0,10) + ' · ' + totals[index] + ' rounds' +
          (counts.records ? ' · ' + counts.records + ' new records' : '');
        chart.append(bar);
      });
      const summary = document.createElement('p');
      summary.textContent = Object.entries(gameNames).map(([game,name]) => name + ' ' +
        days.reduce((n,{counts}) => n + (counts[game] ?? 0),0)).join(' · ');
      activityPanel.replaceChildren(chart,summary);
      element('profile-milestones').replaceChildren(...milestones.map(milestone => {
        const row = document.createElement('li');
        row.textContent = (milestone.test(best,stats) ? '✓ ' : '◇ ') + milestone.title + ' · ' + milestone.detail;
        return row;
      }));
    }, () => {});
    ownerUnsubscribe = onSnapshot(doc(db,'privateConfig','owner'),{includeMetadataChanges:true},snapshot => {
      if (version !== generation) return;
      if (!snapshot.metadata.fromCache && snapshot.get('uid') === user.uid) owner.hidden = false;
    }, () => {
      if (version !== generation) return;
      owner.hidden = true;
      list.replaceChildren();
    });
  });

  element('profile-form').addEventListener('submit',async event => {
    event.preventDefault();
    const user = auth.currentUser;
    const displayName = profileName.value.trim();
    if (!user || user.uid !== activeUid || !displayName) return;
    const version = generation;
    try {
      await setDoc(doc(db,'privateProfiles',user.uid),{email:user.email,displayName,lastSeen:serverTimestamp()});
      if (version === generation) profileStatus.textContent = 'Profile saved.';
    } catch {
      if (version === generation) profileStatus.textContent = 'Profile could not be saved.';
    }
  });

  async function grantRead(uid, action) {
    const grant = doc(collection(db,'ownerAudit'));
    const batch = writeBatch(db);
    batch.set(grant,{uid,action,at:serverTimestamp()});
    batch.set(doc(db,'ownerAccess',uid),{auditId:grant.id,at:serverTimestamp()});
    await batch.commit();
  }

  function auditList(entries) {
    const list = document.createElement('ul');
    const actions = {ban:'Ban',unban:'Unban',reset:'Progress reset'};
    for (const event of entries) {
      const item = document.createElement('li');
      item.textContent = [event.at?.toDate().toLocaleString(),actions[event.action] ?? event.action,
        'Player ID ' + event.target,event.reason, event.until && 'Ends ' + event.until.toDate().toLocaleString()].filter(Boolean).join(' · ');
      list.append(item);
    }
    if (!list.children.length) {
      const item = document.createElement('li');
      item.textContent = 'No moderation actions recorded.';
      list.append(item);
    }
    return list;
  }
  async function loadModerationHistory() {
    const uid = activeUid;
    const version = generation;
    if (!uid || owner.hidden) return;
    history.hidden = false;
    history.textContent = 'Loading moderation history…';
    try {
      await grantRead(uid,'view_moderation_history');
      const entries = [];
      let cursor;
      do {
        const clauses = [orderBy('at','desc'),limit(25)];
        if (cursor) clauses.push(startAfter(cursor));
        const result = await getDocs(query(collection(db,'ownerAudit'),...clauses));
        entries.push(...result.docs.map(doc => doc.data()));
        cursor = result.size === 25 ? result.docs.at(-1) : null;
      } while (cursor && entries.length < 100 && version === generation);
      if (version === generation) history.replaceChildren(auditList(entries.filter(event =>
        ['ban','unban','reset'].includes(event.action)).slice(0,25)));
    } catch {
      if (version === generation) history.textContent = 'Moderation history is unavailable.';
    }
  }
  element('owner-history-button').addEventListener('click',loadModerationHistory);

  async function showPlayer(entry) {
    const uid = activeUid;
    const version = generation;
    selectedUid = entry.id;
    player.hidden = false;
    player.textContent = 'Loading player…';
    try {
      await grantRead(uid,'view_player_stats');
      const [progress,moderation,historyResult] = await Promise.all([
        getDocFromServer(doc(db,'progress',entry.id)),
        getDocFromServer(doc(db,'accountStatus',entry.id)),
        getDocs(query(collection(db,'ownerAudit'),where('target','==',entry.id),limit(25))),
      ]);
      if (version !== generation || selectedUid !== entry.id) return;
      const title = document.createElement('h3');
      title.textContent = entry.get('displayName');
      const stats = document.createElement('ul');
      for (const [game,score] of Object.entries(progress.get('best') ?? {})) {
        const row = document.createElement('li');
        row.textContent = gameNames[game] + ' · ' + score;
        stats.append(row);
      }
      const summary = document.createElement('p');
      const end = moderation.get('until');
      const banned = moderation.get('banned') === true && (!end || end.toMillis() > Date.now());
      summary.textContent = (banned ? end ? 'Banned until ' + end.toDate().toLocaleString() : 'Banned' : 'Active') +
        (stats.children.length ? '' : ' · No saved scores');
      const timelineTitle = document.createElement('h4');
      timelineTitle.textContent = 'Player activity';
      const timeline = document.createElement('ul');
      const events = [
        ...(progress.get('journal') ?? []).map(run => ({at:run.at, text:gameNames[run.game] + ' · ' + (run.won ? 'Won' : 'Played') + ' · ' + run.score})),
        ...historyResult.docs.map(doc => ({at:doc.get('at')?.toMillis() ?? 0,text:doc.get('action') + ' · ' + doc.get('reason')})),
      ].sort((a,b) => b.at-a.at);
      for (const event of events.slice(0,25)) {
        const item = document.createElement('li');
        item.textContent = new Date(event.at).toLocaleString() + ' · ' + event.text;
        timeline.append(item);
      }
      if (!events.length) {
        const item = document.createElement('li');
        item.textContent = 'No activity recorded.';
        timeline.append(item);
      }
      player.replaceChildren(title,summary,stats,timelineTitle,timeline);
      if (uid === entry.id) return;
      const form = document.createElement('form');
      const reason = document.createElement('input');
      reason.required = true;
      reason.maxLength = 300;
      reason.placeholder = 'Reason for this action';
      reason.setAttribute('aria-label','Reason for moderation action');
      form.append(reason);
      const duration = document.createElement('select');
      duration.setAttribute('aria-label','Ban duration');
      for (const [days,label] of [[0,'Permanent'],[1,'1 day'],[7,'7 days'],[30,'30 days']]) duration.add(new Option(label,String(days)));
      form.append(duration);
      for (const [action,label] of [[banned ? 'unban' : 'ban',banned ? 'Unban player' : 'Ban player'],['reset','Reset game progress']]) {
        const button = document.createElement('button');
        button.value = action;
        button.textContent = label;
        form.append(button);
      }
      form.addEventListener('submit',async event => {
        event.preventDefault();
        const action = event.submitter.value;
        if (version !== generation || selectedUid !== entry.id || !reason.value.trim()) return;
        const days = Number(duration.value);
        const until = action === 'ban' && days ? Timestamp.fromMillis(Date.now()+days*86400000) : null;
        const targetName = entry.get('displayName') + ' (' + entry.get('email') + ')';
        const explanation = action === 'reset' ? 'Permanently erase saved scores, journal, milestones and activity. The player must sign in again.' :
          action === 'unban' ? 'Restore access to this player’s existing game progress.' :
          'Sign this player out and block account access ' + (until ? 'until ' + until.toDate().toLocaleString() : 'until you unban them') + '. Their progress is retained.';
        if (!window.confirm(targetName + '\n\n' + explanation)) return;
        const buttons = form.querySelectorAll('button');
        buttons.forEach(button => { button.disabled = true; });
        try {
          const audit = doc(collection(db,'ownerAudit'));
          const batch = writeBatch(db);
          batch.set(audit,{uid,action,target:entry.id,reason:reason.value.trim(),at:serverTimestamp(),...(until ? {until} : {})});
          batch.set(doc(db,'accountStatus',entry.id),{
            banned:action === 'reset' ? moderation.get('banned') === true : action === 'ban',
            until:action === 'reset' ? end ?? null : until,
            resetAt:action === 'reset' ? serverTimestamp() : moderation.get('resetAt') ?? Timestamp.fromMillis(0),
            auditId:audit.id,
          });
          if (action === 'reset') batch.delete(doc(db,'progress',entry.id));
          await batch.commit();
          if (version === generation && selectedUid === entry.id) await showPlayer(entry);
        } catch {
          if (version === generation && selectedUid === entry.id) summary.textContent = 'The account action failed.';
        } finally {
          buttons.forEach(button => { button.disabled = false; });
        }
      });
      player.append(form);
    } catch {
      if (version === generation && selectedUid === entry.id) player.textContent = 'Player details are unavailable.';
    }
  }

  async function readDirectory(cursor) {
    const uid = activeUid;
    const version = generation;
    if (owner.hidden || !uid || uid !== auth.currentUser?.uid) return;
    load.disabled = next.disabled = true;
    ownerStatus.textContent = 'Loading registered players…';
    try {
      await grantRead(uid,'view_registered_players');
      if (version !== generation) return;
      const constraints = cursor ? [startAfter(cursor),limit(25)] : [limit(25)];
      const snapshot = await getDocs(query(collection(db,'privateProfiles'),...constraints));
      if (version !== generation) return;
      page = snapshot.docs.at(-1);
      list.replaceChildren(...snapshot.docs.map(entry => {
        const item = document.createElement('li');
        const {email,displayName,lastSeen} = entry.data();
        const last = lastSeen?.toDate().toLocaleString();
        const open = document.createElement('button');
        open.textContent = [displayName,email,last && 'Last seen ' + last].filter(Boolean).join(' · ');
        open.addEventListener('click',() => showPlayer(entry));
        item.append(open);
        return item;
      }));
      next.hidden = snapshot.size < 25;
      ownerStatus.textContent = snapshot.empty ? 'No players on this page.' : '';
    } catch {
      if (version === generation) ownerStatus.textContent = 'Player directory is unavailable.';
    } finally {
      load.disabled = next.disabled = false;
    }
  }
  load.addEventListener('click',() => readDirectory());
  next.addEventListener('click',() => readDirectory(page));
}
