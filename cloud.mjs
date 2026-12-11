import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {collection, doc, getFirestore, limit, onSnapshot, orderBy, query, runTransaction} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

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
    label.textContent = user ? 'Connecting to cloud saves…' : 'Guest play saves scores on this device.';
    onProgress(null);
    if (!user) return;
    stop = onSnapshot(doc(db,'progress',user.uid),snapshot => {
      if (version !== generation) return;
      label.textContent = snapshot.metadata.fromCache ? 'Cloud saves unavailable offline' : 'Cloud saves connected';
      onProgress(snapshot.data()?.best ?? {});
    }, () => {
      if (version === generation) label.textContent = 'Cloud saves unavailable';
    });
  });
}

export async function savePersonalBest(game, score) {
  const user = auth.currentUser;
  if (!user) return;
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
