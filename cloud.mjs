import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {collection, doc, getDoc, getDocs, getFirestore, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, writeBatch} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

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
  onAuthStateChanged(auth, user => {
    const version = ++generation;
    stop();
    button.disabled = false;
    button.textContent = user ? 'Sign out' : 'Sign in with Google';
    label.textContent = user ? 'Connecting to cloud saves…' : 'Sign in with Google to save progress. Guest rounds are unsaved.';
    onProgress(user ? {} : null,user?.uid ?? null);
    if (!user) return;
    stop = onSnapshot(doc(db,'progress',user.uid),snapshot => {
      if (version !== generation) return;
      label.textContent = snapshot.metadata.fromCache ? 'Cloud saves unavailable offline' : 'Cloud saves connected';
      onProgress(snapshot.data()?.best ?? {},user.uid);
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
      transaction.set(path,{best:{...best,[game]:score}});
    }
  });
}

export function watchLeaderboard(game, render, failed) {
  return onSnapshot(query(collection(db,'leaderboards',game,'scores'),
    orderBy('score', game === 'memory' ? 'asc' : 'desc'),limit(20)),
  { includeMetadataChanges:true }, snapshot => {
    render(snapshot.docs.map(entry => ({ uid:entry.id,...entry.data() })),snapshot.metadata.fromCache);
  }, failed);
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
  const load = element('owner-load');
  const gameNames = {snake:'Snake X',tiles:'2048',cards:'Solitaire',memory:'Memory Match'};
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
    profileStatus.textContent = '';
    ownerStatus.textContent = '';
    list.replaceChildren();
    element('profile-bests').replaceChildren();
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
      element('profile-bests').replaceChildren(...Object.entries(snapshot.get('best') ?? {}).map(([game,score]) => {
        const row = document.createElement('li');
        row.textContent = gameNames[game] + ' · ' + score;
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

  async function readDirectory(cursor) {
    const uid = activeUid;
    const version = generation;
    if (owner.hidden || !uid || uid !== auth.currentUser?.uid) return;
    load.disabled = next.disabled = true;
    ownerStatus.textContent = 'Loading registered players…';
    try {
      const grant = doc(collection(db,'ownerAudit'));
      const batch = writeBatch(db);
      batch.set(grant,{uid,action:'view_registered_players',at:serverTimestamp()});
      batch.set(doc(db,'ownerAccess',uid),{auditId:grant.id,at:serverTimestamp()});
      await batch.commit();
      if (version !== generation) return;
      const constraints = cursor ? [startAfter(cursor),limit(25)] : [limit(25)];
      const snapshot = await getDocs(query(collection(db,'privateProfiles'),...constraints));
      if (version !== generation) return;
      page = snapshot.docs.at(-1);
      list.replaceChildren(...snapshot.docs.map(entry => {
        const item = document.createElement('li');
        const {email,displayName,lastSeen} = entry.data();
        const last = lastSeen?.toDate().toLocaleString();
        item.textContent = [displayName,email,last && 'Last seen ' + last].filter(Boolean).join(' · ');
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
