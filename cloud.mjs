import {addRun, gameNames, modes, milestones, recentDates, encodeDraft, decodeDraft, canWriteDraft} from './arcade.mjs?v=18';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {addDoc, updateDoc, collection, doc, getDocFromServer, getDoc, getDocs, getFirestore, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, Timestamp, where, writeBatch} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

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
  const notice = document.getElementById('ban-notice');
  let resetAt = 0;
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
    label.textContent = user ? 'Connecting to cloud saves…' : signedOutMessage ?? 'Sign in with Google to play and save progress.';
    if (!user) signedOutMessage = undefined;
    onProgress(null,null);
    if (!user) return;
    const session = await user.getIdTokenResult().catch(() => null);
    if (version !== generation || !session) return;
    const signedInAt = Date.parse(session.authTime);
    const firstStatus = await getDocFromServer(doc(db,'accountStatus',user.uid)).catch(() => null);
    if (version !== generation) return;
    if (!firstStatus) { label.textContent = 'Could not verify account access. Reconnect and try again.'; return; }
    function checkStatus(snapshot) {
      if (version !== generation) return;
      const data = snapshot.data();
      resetAt = data?.resetAt?.toMillis() ?? 0;
      const until = data?.until?.toMillis();
      const banned = data?.banned && (!until || until > Date.now());
      if (banned || (data?.resetAt && data.resetAt.toMillis() >= signedInAt)) {
        if (banned) {
          notice.hidden = false;
          document.getElementById('ban-duration').textContent = until ? 'Temporary ban. Access returns ' + new Date(until).toLocaleString() + '.' : 'Permanent ban.';
          document.getElementById('ban-reason').textContent = 'Reason: ' + (data.reason || 'Unavailable for this ban.');
        }
        signedOutMessage = banned ? 'This account is banned from KyHub.' : 'Your progress was reset. Sign in to start again.';
        onProgress(null,null,resetAt);
        label.textContent = signedOutMessage;
        signOut(auth).catch(() => {});
        return false;
      }
      return true;
    }
    if (!checkStatus(firstStatus)) return;
    notice.hidden = true;
    stopStatus = onSnapshot(doc(db,'accountStatus',user.uid),checkStatus,() => {
      if (version !== generation) return;
      onProgress(null,null,resetAt);
      label.textContent = 'Account access could not be verified.';
    });
    stop = onSnapshot(doc(db,'progress',user.uid),{includeMetadataChanges:true},snapshot => {
      if (version !== generation || snapshot.metadata.fromCache) return;
      label.textContent = 'Cloud saves connected';
      onProgress(snapshot.data() ?? {},user.uid,resetAt);
    }, () => {
      if (version === generation) {
        onProgress(null,null,resetAt);
        label.textContent = 'Account access or cloud saves are unavailable.';
      }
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

export async function saveRun(run, expectedUid, draft = null) {
  if (auth.currentUser?.uid !== expectedUid) throw Error('Sign in to save progress');
  const path = doc(db,'progress',expectedUid);
  return runTransaction(db,async transaction => {
    if (auth.currentUser?.uid !== expectedUid) throw Error('Account changed');
    const snapshot = await transaction.get(path);
    const state = await transaction.get(doc(db,'accountStatus',expectedUid));
    if (run.at <= (state.get('resetAt')?.toMillis() ?? 0)) return false;
    const stored = snapshot.data() ?? {};
    const current = draft ? withDraft(stored,draft) : stored;
    const updated = addRun(current,run);
    if (updated !== stored) transaction.set(path,updated);
    return updated.stats?.[run.game + '_' + run.mode]?.best === run.score &&
      current.stats?.[run.game + '_' + run.mode]?.best !== run.score;
  });
}

function withDraft(data,draft) {
  const previous = data.drafts?.[draft.game];
  if (draft.editor) {
    if (!canWriteDraft(previous,draft)) {
      if (draft.clearId) return data;
      const error = new Error('Another session changed this save');
      error.code = 'draft-conflict';
      error.remote = decodeDraft(previous) ?? null;
      throw error;
    }
    if (draft.clearId && previous?.id !== draft.clearId) return data;
  } else if (previous?.editor || previous?.updatedAt > draft.updatedAt ||
      (draft.clearId && previous?.id && previous.id !== draft.clearId)) return data;
  return {...data,best:data.best ?? {},drafts:{...data.drafts,[draft.game]:encodeDraft(draft)}};
}

export async function saveDraft(draft,uid) {
  if (auth.currentUser?.uid !== uid) throw Error('Account changed');
  const path = doc(db,'progress',uid);
  return runTransaction(db,async tx => {
    const snapshot = await tx.get(path);
    const state = await tx.get(doc(db,'accountStatus',uid));
    if (draft.updatedAt <= (state.get('resetAt')?.toMillis() ?? 0)) return;
    if (auth.currentUser?.uid !== uid) throw Error('Account changed');
    const current = snapshot.data() ?? {};
    const updated = withDraft(current,draft);
    if (updated !== current) tx.set(path,updated);
  });
}

export function connectProfile(onOwnerAccess) {
  const element = id => document.getElementById(id);
  const panel = element('profile');
  const owner = element('owner-nav');
  const profileStatus = element('profile-status');
  const ownerStatus = element('owner-status');
  const profileName = element('profile-name');
  const list = element('owner-accounts');
  const next = element('owner-next');
  const historyNext = element('owner-history-next');
  let historyCursor, directoryEntries = [];
  const player = element('owner-player');
  const history = element('owner-history');
  let selectedUid;
  let journal = [], journalPage = 0, journalZone, directoryRequest = 0;
  const load = element('owner-load');
  const journalGame = element('journal-game'), journalMode = element('journal-mode'), journalResult = element('journal-result');
  journalGame.replaceChildren(new Option('All games',''),...Object.entries(gameNames).map(([key,name]) => new Option(name,key)));
  let feedbackCursor, indexedField;
  let activeUid, page, unsubscribe = () => {};
  let ownerUnsubscribe = () => {};
  let generation = 0;

  onAuthStateChanged(auth, async user => {
    const version = ++generation;
    unsubscribe();
    ownerUnsubscribe();
    activeUid = user?.uid;
    if (!user) panel.hidden = true;
    onOwnerAccess(false);
    next.hidden = true;
    page = undefined;
    selectedUid = undefined;
    player.hidden = true;
    player.replaceChildren();
    historyCursor = undefined;
    directoryEntries = [];
    directoryRequest++;
    journal = [];
    journalPage = 0;
    journalZone = undefined;
    historyNext.hidden = true;
    history.hidden = false;
    element('owner-history-view').hidden = true;
    element('owner-directory').hidden = false;
    load.setAttribute('aria-pressed','true');
    element('owner-history-button').setAttribute('aria-pressed','false');
    history.replaceChildren();
    element('owner-feedback-list').replaceChildren();
    element('owner-summary').textContent='';
    element('announcement-preview').textContent='';
    element('announcement-text').value='';
    feedbackCursor=undefined;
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
        const displayName=current.get('displayName') ?? (user.displayName?.trim().slice(0,32) || 'Player');
        tx.set(profile,{email:user.email,displayName,searchName:displayName.toLowerCase(),searchEmail:user.email.toLowerCase(),lastSeen:serverTimestamp()});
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
        row.textContent = name + ' · ' + (score === undefined || score === 0 ? 'No games saved yet' : game === 'memory' ? score + ' turns' : score);
        return row;
      }));
      const {best = {}, stats = {}, journal:entries = [], activity = {}, activityZone} = snapshot.data() ?? {};
      journal = entries;
      journalZone = activityZone;
      for (const [key,modeStats] of Object.entries(stats)) {
        const [game,mode] = key.split('_');
        if (!modes[game]?.[mode]) continue;
        const row = document.createElement('li');
        const abandoned = journal.filter(run => run.game === game && run.mode === mode && !run.finished).length;
        const completed = modeStats.completed ?? Math.max(modeStats.wins,modeStats.played - abandoned);
        const ratio = completed ? Math.round(modeStats.wins / completed * 100) : 0;
        const wins = completed && ['tiles','cards','memory'].includes(game) ? ' · ' + ratio + '% wins' : '';
        row.textContent = gameNames[game] + ' · ' + modes[game][mode] + ' · ' + completed + ' finished · ' +
          (modeStats.played - completed) + ' left early' + (modeStats.best > 0 ? ' · Best ' + modeStats.best : '') + wins +
          (modeStats.fewestMoves == null ? '' : ' · Fewest winning moves ' + modeStats.fewestMoves);
        element('profile-bests').append(row);
      }
      renderJournal();
      const activityPanel = element('profile-activity');
      const days = recentDates(Date.now(),snapshot.get('activityZone')).map(date => ({date,counts:activity[date] ?? {}}));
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
        bar.title = date + ' · ' + totals[index] + ' rounds' +
          (counts.records ? ' · ' + counts.records + ' new records' : '');
        chart.append(bar);
      });
      const summary = document.createElement('p');
      summary.textContent = Object.entries(gameNames).map(([game,name]) => name + ' ' +
        days.reduce((n,{counts}) => n + (counts[game] ?? 0),0)).join(' · ');
      activityPanel.replaceChildren(chart,summary);
      const week=days.slice(-7);
      const gameTotals=Object.entries(gameNames).map(([game,name])=>[name,week.reduce((n,day)=>n+(day.counts[game]??0),0)]).sort((a,b)=>b[1]-a[1]);
      const played=gameTotals.reduce((sum,row)=>sum+row[1],0);
      element('weekly-summary').textContent=played ? played+' rounds · '+gameTotals[0][0]+' most played · '+week.reduce((n,day)=>n+(day.counts.records??0),0)+' new records' : 'No rounds saved this week.';
      const latest=journal.find(run=>run.finished);
      element('recent-highlight').textContent=latest ? 'Latest finished round · '+gameNames[latest.game]+' · '+latest.score+(latest.game==='words'||latest.game==='memory'?' turns':' points') : 'Finish a round to see your latest result here.';
      element('profile-milestones').replaceChildren(...milestones.map(milestone => {
        const row = document.createElement('li');
        row.textContent = (milestone.test(best,stats) ? '✓ ' : '◇ ') + milestone.title + ' · ' + milestone.detail;
        return row;
      }));
    }, () => {});
    ownerUnsubscribe = onSnapshot(doc(db,'privateConfig','owner'),{includeMetadataChanges:true},snapshot => {
      if (version !== generation) return;
      if (!snapshot.metadata.fromCache) onOwnerAccess(snapshot.get('uid') === user.uid);
    }, () => {
      if (version !== generation) return;
      onOwnerAccess(false);
      list.replaceChildren();
    });
  });

  function updateJournalModes() {
    const options = journalGame.value ? Object.entries(modes[journalGame.value]) :
      [...new Map(Object.values(modes).flatMap(Object.entries)).keys()].map(mode =>
        [mode,{standard:'Standard',relaxed:'Relaxed',expert:'Expert',obstacles:'Obstacle course',timed:'60-second challenge',versus:'Pass and play',daily:'Daily challenge',compact:'Compact 3 × 3',large:'Large 5 × 5'}[mode]]);
    journalMode.replaceChildren(new Option('All modes',''),...options.map(([key,value]) => new Option(value,key)));
  }
  function renderJournal() {
    const result = journalResult.value;
    const matches = journal.filter(run => (!journalGame.value || run.game === journalGame.value) &&
      (!journalMode.value || run.mode === journalMode.value) &&
      (!result || (result === 'won' ? run.won && run.finished : result === 'finished' ? run.finished : !run.finished)));
    journalPage = Math.min(journalPage,Math.max(0,Math.ceil(matches.length / 10)-1));
    const page = matches.slice(journalPage*10,journalPage*10+10);
    const formatter = new Intl.DateTimeFormat(undefined,{timeZone:journalZone,dateStyle:'medium'});
    element('profile-journal').replaceChildren(...(page.length ? page : [null]).map(run => {
      const row = document.createElement('li');
      row.textContent = run ? [gameNames[run.game],modes[run.game]?.[run.mode],
        run.finished ? run.won ? 'Won' : 'Finished' : 'Left early',run.score +
        (run.mode === 'versus' ? ' pairs vs ' + run.opponent : run.game === 'memory' ? ' turns' : ' pts'),
        run.dailyDay && 'Challenge ' + run.dailyDay,formatter.format(run.at)].filter(Boolean).join(' · ') :
        journal.length ? 'No rounds match these filters.' : 'Your saved rounds will appear here.';
      return row;
    }));
    element('journal-newer').hidden = journalPage === 0;
    element('journal-older').hidden = matches.length <= (journalPage+1)*10;
  }
  updateJournalModes();
  journalGame.addEventListener('change',() => {journalPage=0; updateJournalModes(); renderJournal();});
  for (const filter of [journalMode,journalResult]) filter.addEventListener('change',() => {journalPage=0;renderJournal();});
  element('journal-newer').addEventListener('click',() => {journalPage--;renderJournal();});
  element('journal-older').addEventListener('click',() => {journalPage++;renderJournal();});

  element('profile-form').addEventListener('submit',async event => {
    event.preventDefault();
    const user = auth.currentUser;
    const displayName = profileName.value.trim();
    if (!user || user.uid !== activeUid || !displayName) return;
    const version = generation;
    try {
      await setDoc(doc(db,'privateProfiles',user.uid),{email:user.email,displayName,searchName:displayName.toLowerCase(),searchEmail:user.email.toLowerCase(),lastSeen:serverTimestamp()});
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
  async function loadModerationHistory(cursor) {
    const uid = activeUid;
    const version = generation;
    if (!uid || owner.hidden) return;
    history.hidden = false;
    history.textContent = 'Loading moderation history…';
    try {
      await grantRead(uid,'view_moderation_history');
      const action=element('history-action').value;
      const date=element('history-start').value;
      const filters = [action?where('action','==',action):where('action','in',['ban','unban','reset']),orderBy('at','desc'),limit(25)];
      if(date)filters.push(where('at','>=',Timestamp.fromDate(new Date(date+'T00:00:00'))));
      if (cursor) filters.push(startAfter(cursor));
      const result = await getDocs(query(collection(db,'ownerAudit'),...filters));
      if (version !== generation) return;
      historyCursor = result.docs.at(-1);
      historyNext.hidden = result.size < 25;
      history.replaceChildren(auditList(result.docs.map(entry => entry.data())));
    } catch {
      if (version === generation) history.textContent = 'Moderation history is unavailable.';
    }
  }
  function showOwnerView(view) {
    const panels={overview:'owner-overview',players:'owner-directory',history:'owner-history-view',feedback:'owner-feedback',announcement:'owner-announcement'};
    const buttons={overview:'owner-overview-button',players:'owner-load',history:'owner-history-button',feedback:'owner-feedback-button',announcement:'owner-announcement-button'};
    for(const [key,id] of Object.entries(panels)) {
      element(id).hidden=key!==view;
      element(buttons[key]).setAttribute('aria-pressed',String(key===view));
    }
  }
  async function loadOverview() {
    const uid=activeUid, version=generation;
    if(!uid||owner.hidden)return;
    const summary=element('owner-summary');
    summary.textContent='Loading overview…';
    try {
      await grantRead(uid,'view_registered_players');
      const [people,bans,actions]=await Promise.all([
        getDocs(query(collection(db,'privateProfiles'),orderBy('lastSeen','desc'),limit(5))),
        getDocs(query(collection(db,'accountStatus'),where('banned','==',true),limit(25))),
        getDocs(query(collection(db,'ownerAudit'),where('action','in',['ban','unban','reset']),orderBy('at','desc'),limit(3))),
      ]);
      if(version!==generation)return;
      const active=bans.docs.filter(entry=>!entry.get('until')||entry.get('until').toMillis()>Date.now());
      const expiring=active.filter(entry=>entry.get('until')?.toMillis()<Date.now()+86400000);
      const lines=[(bans.size===25?'First 25 ban records · ':'')+active.length+' active bans · '+expiring.length+' expiring within 24 hours',
        'Recent players · '+(people.docs.map(entry=>entry.get('displayName')).join(', ')||'None'),
        'Recent actions · '+(actions.docs.map(entry=>entry.get('action')+' '+entry.get('at')?.toDate().toLocaleDateString()).join(', ')||'None')];
      summary.replaceChildren(...lines.map(line=>{const item=document.createElement('span');item.textContent=line;return item;}));
    } catch {if(version===generation)summary.textContent='Overview is unavailable.';}
  }
  async function loadFeedback(cursor) {
    const uid=activeUid,version=generation,list=element('owner-feedback-list');
    if(!uid||owner.hidden)return;
    list.textContent='Loading reports…';
    try {
      await grantRead(uid,'view_registered_players');
      const clauses=[orderBy('at','desc'),limit(25)];
      if(cursor)clauses.push(startAfter(cursor));
      const result=await getDocs(query(collection(db,'feedback'),...clauses));
      if(version!==generation)return;
      feedbackCursor=result.docs.at(-1);
      element('feedback-next').hidden=result.size<25;
      list.replaceChildren(...result.docs.map(entry=>{
        const item=document.createElement('li');
        const text=document.createElement('p');
        text.textContent=(gameNames[entry.get('game')]??'General')+' · '+(modes[entry.get('game')]?.[entry.get('mode')]??'General')+' · '+entry.get('text');
        const select=document.createElement('select');
        select.setAttribute('aria-label','Report status');
        for(const [key,value] of [['new','New'],['review','In review'],['resolved','Resolved']])select.add(new Option(value,key));
        select.value=entry.get('status');
        select.addEventListener('change',async()=>{
          if(version!==generation||owner.hidden)return;
          try{await grantRead(uid,'view_registered_players');await updateDoc(entry.ref,{status:select.value});}
          catch{select.value=entry.get('status');}
        });
        item.append(text,select);
        return item;
      }));
      if(result.empty) list.textContent='No feedback reports.';
    }catch{if(version===generation)list.textContent='Feedback is unavailable.';}
  }
  element('owner-overview-button').addEventListener('click',()=>{showOwnerView('overview');void loadOverview();});
  element('owner-feedback-button').addEventListener('click',()=>{showOwnerView('feedback');void loadFeedback();});
  element('feedback-next').addEventListener('click',()=>loadFeedback(feedbackCursor));
  element('owner-announcement-button').addEventListener('click',()=>showOwnerView('announcement'));
  element('announcement-text').addEventListener('input',()=>{element('announcement-preview').textContent=element('announcement-text').value.trim();});
  element('announcement-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const text=element('announcement-text').value.trim();
    const status=element('announcement-status');
    if(owner.hidden||!activeUid||!text||!window.confirm('Publish this announcement for all KyHub visitors?'))return;
    try{
      await setDoc(doc(db,'siteInfo','announcement'),{text,at:serverTimestamp(),until:Timestamp.fromMillis(Date.now()+Number(element('announcement-duration').value)*86400000)});
      status.textContent='Announcement published.';
    }catch{status.textContent='Announcement could not be published.';}
  });
  element('owner-history-button').addEventListener('click',() => {
    showOwnerView('history');
    void loadModerationHistory();
  });
  historyNext.addEventListener('click',() => loadModerationHistory(historyCursor));
  for(const id of ['history-action','history-start'])element(id).addEventListener('change',()=>loadModerationHistory());

  async function showPlayer(entry) {
    const uid = activeUid;
    const version = generation;
    selectedUid = entry.id;
    player.hidden = false;
    player.textContent = 'Loading player…';
    try {
      await grantRead(uid,'view_player_stats');
      async function playerAudit(cursor) {
        const terms=[where('target','==',entry.id),orderBy('at','desc'),limit(25)];
        if(cursor)terms.push(startAfter(cursor));
        return getDocs(query(collection(db,'ownerAudit'),...terms));
      }
      const [progress,moderation,historyResult] = await Promise.all([
        getDocFromServer(doc(db,'progress',entry.id)),
        getDocFromServer(doc(db,'accountStatus',entry.id)),
        playerAudit().catch(()=>getDocs(query(collection(db,'ownerAudit'),where('target','==',entry.id),limit(25)))),
      ]);
      if (version !== generation || selectedUid !== entry.id) return;
      const title = document.createElement('h3');
      title.textContent = entry.get('displayName');
      const emailRow = document.createElement('p');
      emailRow.textContent = entry.get('email') ?? '';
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
      const older=document.createElement('button');
      older.type='button';older.textContent='Older actions';older.hidden=historyResult.size<25;
      let cursor=historyResult.docs.at(-1);
      older.addEventListener('click',async()=>{
        older.disabled=true;
        try{await grantRead(uid,'view_player_stats');const result=await playerAudit(cursor);if(version!==generation||selectedUid!==entry.id)return;
          for(const entry of result.docs){const item=document.createElement('li');item.textContent=entry.get('at')?.toDate().toLocaleString()+' · '+entry.get('action')+' · '+entry.get('reason');timeline.append(item);}
          cursor=result.docs.at(-1);older.hidden=result.size<25;
        }catch{older.textContent='Could not load older actions';}
        finally{older.disabled=false;}
      });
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
      summary.className = 'player-status' + (banned ? ' player-banned' : '');
      const playerTabs=document.createElement('nav'); playerTabs.className='results-nav';
      player.replaceChildren(title,emailRow,summary,playerTabs,stats,timelineTitle,timeline,older);
      function selectPlayerPane(which){stats.hidden=which!=='Stats';timelineTitle.hidden=timeline.hidden=which!=='Activity';older.hidden=which!=='Activity'||historyResult.size<25;const form=player.querySelector('form'); if(form)form.hidden=which!=='Moderation';for(const tab of playerTabs.children)tab.setAttribute('aria-pressed',String(tab.textContent===which));}
      for(const label of uid===entry.id?['Stats','Activity']:['Stats','Activity','Moderation']){const tab=document.createElement('button');tab.textContent=label;tab.type='button';tab.addEventListener('click',()=>selectPlayerPane(label));playerTabs.append(tab);}
      selectPlayerPane('Stats');
      if (matchMedia('(max-width: 700px)').matches) player.focus();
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
      duration.hidden = banned && !end;
      form.append(duration);
      const actions=[[banned?'unban':'ban',banned?end?'Unban early':'Unban player':'Ban player'],['reset','Reset game progress']];
      if(banned&&end){actions.unshift(['ban','Extend temporary ban']);duration.value='1';}
      for (const [action,label] of actions) {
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
        const until = action === 'ban' && days ? Timestamp.fromMillis(Math.min(Date.now()+30*86400000,Math.max(Date.now(),banned ? end?.toMillis()??0 : 0)+days*86400000)) : null;
        if(banned&&end&&action==='ban'&&!days)return;
        const targetName = entry.get('displayName') + ' (' + entry.get('email') + ') · ' + (banned ? 'Banned' : 'Active');
        const explanation = action === 'reset' ? 'Permanently erase saved scores, journal, milestones and activity. The player must sign in again.' :
          action === 'unban' ? 'Restore access to this player’s existing game progress.' :
          'Sign this player out and block account access ' + (until ? 'until ' + until.toDate().toLocaleString() : 'until you unban them') + '. Their progress is retained.';
        if (!window.confirm(targetName + '\n\n' + explanation)) return;
        if(action==='reset'&&window.prompt('Type RESET to confirm this permanent progress reset.')!=='RESET')return;
        const buttons = form.querySelectorAll('button');
        buttons.forEach(button => { button.disabled = true; });
        try {
          const audit = doc(collection(db,'ownerAudit'));
          await grantRead(uid,'view_player_stats');
          await runTransaction(db,async tx => {
            const path = doc(db,'accountStatus',entry.id);
            const current = await tx.get(path);
            if(current.get('auditId')!==moderation.get('auditId'))throw Error('Account changed; reopen its profile.');
          tx.set(audit,{uid,action,target:entry.id,reason:reason.value.trim(),at:serverTimestamp(),...(until ? {until} : {})});
          tx.set(path,{
            banned:action === 'reset' ? current.get('banned') === true : action === 'ban',
            until:action === 'reset' ? current.get('until') ?? null : until,
            reason:action === 'reset' ? current.get('reason') ?? null : action === 'ban' ? reason.value.trim() : null,
            resetAt:action === 'reset' ? serverTimestamp() : current.get('resetAt') ?? Timestamp.fromMillis(0),
            auditId:audit.id,
          });
          if (action === 'reset') tx.delete(doc(db,'progress',entry.id));
          });
          if (version === generation && selectedUid === entry.id) {
            directoryEntries = directoryEntries.map(row => row.entry.id === entry.id && action !== 'reset'
              ? {...row,banned:action === 'ban'} : row);
            renderDirectory();
            await showPlayer(entry);
          }
        } catch {
          if (version === generation && selectedUid === entry.id) summary.textContent = 'The account action failed.';
        } finally {
          buttons.forEach(button => { button.disabled = false; });
        }
      });
      player.append(form);
      selectPlayerPane('Stats');
    } catch {
      if (version === generation && selectedUid === entry.id) player.textContent = 'Player details are unavailable.';
    }
  }

  function renderDirectory() {
    if (selectedUid && !directoryEntries.some(({entry}) => entry.id === selectedUid)) {
      selectedUid = undefined;
      player.hidden = true;
      player.replaceChildren();
    }
    list.replaceChildren(...directoryEntries.map(({entry,banned}) => {
      const item = document.createElement('li');
      const {email,displayName,lastSeen} = entry.data();
      const open = document.createElement('button');
      open.textContent = [displayName,email,banned ? 'Banned' : 'Active',lastSeen && 'Last seen ' + lastSeen.toDate().toLocaleString()].filter(Boolean).join(' · ');
      open.addEventListener('click',() => showPlayer(entry));
      item.append(open);
      return item;
    }));
    if (!list.children.length) {
      const empty = document.createElement('li');
      empty.textContent = 'No matching players.';
      list.append(empty);
    }
  }

  async function readDirectory(cursor) {
    const uid = activeUid;
    const version = generation;
    if (owner.hidden || !uid || uid !== auth.currentUser?.uid) return;
    const request = ++directoryRequest;
    const valid = () => request === directoryRequest && version === generation;
    const needle = element('owner-search').value.trim().toLowerCase();
    const filter = element('owner-filter').value;
    load.disabled = next.disabled = true;
    ownerStatus.textContent = 'Searching registered players…';
    try {
      let grantUntil = 0, hasMore = true;
      const entries = [];
      if (!cursor) indexedField=undefined;
      if (needle && !cursor) {
        await grantRead(uid,'view_registered_players');
        grantUntil=Date.now()+20000;
        for(const field of (needle.includes('@')?['searchEmail','searchName']:['searchName','searchEmail'])) {
          const indexed = await getDocs(query(collection(db,'privateProfiles'),where(field,'>=',needle),where(field,'<=',needle+'\uf8ff'),orderBy(field),limit(1)));
          if(!valid())return;
          if(!indexed.empty){indexedField=field;break;}
        }
      }
      while (valid() && hasMore && entries.length < 25) {
        if (Date.now() >= grantUntil) {
          await grantRead(uid,'view_registered_players');
          grantUntil = Date.now() + 20000;
        }
        const constraints = indexedField ? [where(indexedField,'>=',needle),where(indexedField,'<=',needle+'\uf8ff'),orderBy(indexedField)] : [];
        if(cursor)constraints.push(startAfter(cursor));
        constraints.push(limit(25));
        const snapshot = await getDocs(query(collection(db,'privateProfiles'),...constraints));
        if (!valid()) return;
        const matching = snapshot.docs.filter(entry =>
          (entry.get('displayName') + ' ' + entry.get('email')).toLowerCase().includes(needle));
        const statuses = await Promise.all(matching.map(async entry => {
          const data = (await getDocFromServer(doc(db,'accountStatus',entry.id))).data();
          return {entry,banned:data?.banned === true && (!data.until || data.until.toMillis() > Date.now())};
        }));
        for (const result of statuses.filter(row => filter === 'all' || row.banned === (filter === 'banned'))) entries.push(result);
        hasMore = entries.length > 25 || snapshot.size === 25;
        cursor = entries.length > 25 ? entries[24].entry : snapshot.docs.at(-1);
      }
      if (!valid()) return;
      page = cursor;
      directoryEntries = entries.slice(0,25);
      renderDirectory();
      next.hidden = !hasMore || !page;
      ownerStatus.textContent = '';
    } catch {
      if (valid()) ownerStatus.textContent = 'Player directory is unavailable.';
    } finally {
      if (valid()) load.disabled = next.disabled = false;
    }
  }
  let searchDelay;
  function changeDirectoryFilter() {
    directoryRequest++;
    directoryEntries = [];
    selectedUid = undefined;
    player.hidden = true;
    player.replaceChildren();
    list.replaceChildren();
    next.hidden = true;
    ownerStatus.textContent = 'Searching registered players…';
    clearTimeout(searchDelay);
    searchDelay = setTimeout(() => readDirectory(),220);
  }
  element('owner-search').addEventListener('input',changeDirectoryFilter);
  element('owner-filter').addEventListener('change',changeDirectoryFilter);
  load.addEventListener('click',() => {showOwnerView('players'); void readDirectory();});
  owner.addEventListener('click',() => { if (owner.hidden) return; showOwnerView('overview'); void loadOverview(); });
  next.addEventListener('click',() => readDirectory(page));

}

export function connectExtras() {
  const element=id=>document.getElementById(id);
  const announcement=element('announcement');
  const announcementRef=doc(db,'siteInfo','announcement');
  let expiration;
  onSnapshot(announcementRef,snapshot=>{
    clearTimeout(expiration);
    const data=snapshot.data();
    const remaining=(data?.until?.toMillis()??0)-Date.now();
    announcement.hidden=remaining<=0;
    announcement.textContent=remaining>0?data.text:'';
    if(remaining>0)expiration=setTimeout(()=>{announcement.hidden=true;},remaining);
  },()=>{announcement.hidden=true;});
  const game=element('feedback-game');
  for(const [id,label] of Object.entries(gameNames))game.add(new Option(label,id));
  const mode=element('feedback-mode');
  const refreshModes=()=>mode.replaceChildren(new Option('General',''),...Object.entries(modes[game.value]??{}).map(([id,label])=>new Option(label,id)));
  game.addEventListener('change',refreshModes);
  const form=element('feedback-form');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const uid=auth.currentUser?.uid;
    const text=element('feedback-text').value.trim();
    const status=element('feedback-status');
    if(!uid||text.length<5)return;
    const submit=form.querySelector('button');
    submit.disabled=true;
    try {
      await addDoc(collection(db,'feedback'),{uid,game:game.value,mode:mode.value,text,status:'new',at:serverTimestamp()});
      form.reset();
      refreshModes();
      status.textContent='Report sent.';
    }catch{status.textContent='Could not send the report.';}
    finally{submit.disabled=false;}
  });
}
