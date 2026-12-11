import {newBlocks,moveBlocks,blockCells,blockGrounded,landing,gradeGuess,dailyWord,wordAnswers} from './puzzles.mjs?v=18';
import {modes,dailySolitaire,rotatingChallenge,gameNames,decodeDraft,draftRevision,compareRound,addRun,milestones} from './arcade.mjs?v=18';
import {directions, shuffle, slide, spawn, snakeStep, deal, seededRandom, suits, queueSnakeTurn, solitaireMove, drawCard} from './games.mjs?v=18';

const byId = id => document.getElementById(id);
const board = byId('board');
const controls = byId('controls');
const status = byId('status');
const games = {
  blocks:{title:'Orbit Blocks',symbol:'▦',description:'Tetris-style falling blocks. Fill rows to clear them.'},
  words:{title:'Word Orbit',symbol:'Aa',description:'Wordle-style daily puzzles. Six guesses to solve it.'},
  snake: { title:'Snake X', symbol:'●', description:'Collect energy and grow.', help:'Use arrow keys, swipe the board, or tap a direction.' },
  tiles: { title:'2048', symbol:'▦', description:'Slide and merge matching tiles.', help:'Swipe, use arrow keys or tap a direction to merge matching tiles.' },
  cards: { title:'Solitaire', symbol:'♠', description:'Build four foundations.', help:'Draw one card at a time. Select a card or stack, then select its destination. Build down in alternating colours or up by suit on the foundations.' },
  memory: { title:'Memory Match', symbol:'✦', description:'Turn over cards and find pairs.', help:'Turn over two cards at a time to find all eight pairs.' },
};
let game, state, timer, score, ended, moveDirection;
let accountRecords = null, accountUid = null, cloud;
let round, resetAt = 0, saving = false, saveTimer, ownerAllowed = false, retryDelay=2000;
const pending = new Map();
let syncFailed = false;
const modeSelect = byId('mode');
const abbreviateTime = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
const obstacles = new Set([37,38,39,40,66,82,98,157,173,189,215,216,217,218]);
const symbolSets = {planets:['🌞','🌙','⭐','🌍','🪐','🌠','☄️','🌌','🚀','🛰️','🔭','👾','🛸','✨','🌈','🧭','🌑','🔮'],shapes:['●','▲','■','◆','✦','⬢','⬟','◈','✿','✚','☰','⊕','◐','♢','⬣','✣','❖','⊗'],animals:['🦊','🐸','🐱','🐼','🐝','🦉','🐳','🦋','🦁','🐙','🐢','🐨','🦜','🦦','🐺','🦩','🦈','🦔']};
const explanations = {
  blocks:'Move and rotate falling shapes to fill rows. Up rotates, Space drops, and P pauses. On touch screens use the buttons below the board.',
  words:'Guess the five-letter word in six tries. Green means correct position, yellow means elsewhere, and grey means no match. Repeated letters are counted separately.',
  snake:'Steer with swipes, arrows, or the direction pad. Collect energy orbs to grow. Hitting a wall, obstacle, or your own body ends the run.',
  tiles:'Swipe or use the arrows to slide all tiles. Matching tiles merge once per move. Reach 2048 and keep playing until no moves remain.',
  cards:'Drag a face-up card or select it and then select a destination. Draw from the stock. Stack cards in descending order with alternating colours. Move each suit to its foundation from ace to king. Use Hint for a legal move or Undo to take back your last move.',
  memory:'Flip two cards. Matches stay visible. Find every pair. In Two players mode, pass the device after a miss. A match earns a point and another turn.',
};

const preferences = {sound:false,haptics:false,largeCards:false,highContrast:false,theme:'space',memory:'planets',favorite:'',reduced:false};
try {
  if (localStorage.getItem('kyhub-feedback') === 'on') preferences.sound = preferences.haptics = true;
  Object.assign(preferences,JSON.parse(localStorage.getItem('kyhub-preferences')) ?? {});
} catch { /* storage unavailable */ }
let audio;
function unlockAudio() {
  if (!preferences.sound) return;
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}
function playFeedback(pitch) {
  if (preferences.haptics) navigator.vibrate?.(22);
  if (!preferences.sound || !audio || audio.state !== 'running') return;
  const tone = audio.createOscillator(), amplitude = audio.createGain();
  const now = audio.currentTime;
  tone.type = 'sine';
  tone.frequency.setValueAtTime(pitch,now);
  amplitude.gain.setValueAtTime(.07,now);
  amplitude.gain.exponentialRampToValueAtTime(.001,now+.12);
  tone.connect(amplitude).connect(audio.destination);
  tone.start(now);
  tone.stop(now+.12);
}
for (const [id,key,attribute] of [
  ['sound-setting','sound'],['haptics-setting','haptics'],['large-cards','largeCards','large-cards'],
  ['high-contrast','highContrast','high-contrast'],['reduced-setting','reduced','reduced-effects'],
]) {
  const input = byId(id);
  input.checked = Boolean(preferences[key]);
  if (attribute) document.documentElement.classList.toggle(attribute,input.checked);
  input.addEventListener('change',() => {
    preferences[key] = input.checked;
    if (attribute) document.documentElement.classList.toggle(attribute,input.checked);
    try {localStorage.setItem('kyhub-preferences',JSON.stringify(preferences));} catch { /* storage unavailable */ }
    unlockAudio();
    if (key === 'sound' || key === 'haptics') playFeedback(550);
  });
}

for(const [id,key] of [['theme-setting','theme'],['memory-setting','memory'],['favorite-setting','favorite']]) {
  const select=byId(id);
  if(key==='favorite') for(const [game,title] of Object.entries(gameNames)) for(const [mode,label] of Object.entries(modes[game])) {
    select.add(new Option(title+' · '+label,game+'_'+mode));
  }
  select.value=preferences[key];
  select.addEventListener('change',()=>{
    preferences[key]=select.value;
    try{localStorage.setItem('kyhub-preferences',JSON.stringify(preferences));}catch{}
    refreshDisplayPreferences();
  });
}
function refreshDisplayPreferences() {
  document.documentElement.dataset.theme=preferences.theme;
  const [key,mode]=preferences.favorite.split('_');
  const favorite=byId('favorite-game');
  favorite.hidden=!modes[key]?.[mode]||!accountUid;
  if(favorite.hidden)return;
  favorite.textContent='★ '+gameNames[key]+' · '+modes[key][mode];
  favorite.onclick=()=>{
    if(mode==='daily'&&key!=='words'){const {day,seed}=dailySolitaire();start(key,mode,seed,null,day);}
    else if(mode==='standard') openGame(key);
    else start(key,mode);
  };
}
refreshDisplayPreferences();

function button(label, action, classes = '') {
  const element = document.createElement('button');
  element.textContent = label;
  element.className = classes;
  element.addEventListener('click', action);
  return element;
}
function grid(columns, classes = '') {
  const element = document.createElement('div');
  element.className = 'grid ' + classes;
  element.style.setProperty('--columns', columns);
  board.append(element);
  return element;
}
function cell(parent, text = '', classes = '') {
  const element = document.createElement('div');
  element.className = 'cell ' + classes;
  element.textContent = text;
  parent.append(element);
  return element;
}
function updateScore(value, save = true) {
  if (save && (game === "memory" || value > score)) playFeedback(660);
  score = value;
  if (save && round?.mode === 'standard' && round.uid && round.uid === accountUid && cloud &&
      (game === 'snake' || game === 'tiles') && value > (round.submittedBest ?? accountRecords?.best?.[game] ?? 0)) {
    const active = round;
    active.submittedBest = value;
    cloud.savePersonalBest(game,value,active.uid).catch(() => {
      if (round === active) active.submittedBest = undefined;
    });
  }
  byId('score').textContent = (game === 'memory' || game === 'words' ? 'Turns ' : game === 'cards' ? 'Foundation cards ' : 'Score ') + score;
  const mode = round?.mode ?? 'standard';
  const best = mode === 'standard' ? accountRecords?.best?.[game] : accountRecords?.stats?.[game + '_' + mode]?.best;
  byId('best').textContent = 'Best ' + (best ?? '—');
}
function outbox(uid) {
  if (pending.has(uid)) return pending.get(uid);
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem('kyhub-outbox:' + uid)) ?? []; } catch { /* storage unavailable */ }
  if (!Array.isArray(rows)) rows = [];
  pending.set(uid,rows);
  return rows;
}

function keepOutbox(uid,rows) {
  pending.set(uid,rows);
  try {
    if (rows.length) localStorage.setItem('kyhub-outbox:' + uid,JSON.stringify(rows));
    else localStorage.removeItem('kyhub-outbox:' + uid);
  } catch { /* in-memory retry remains available */ }
  if (accountUid === uid) renderContinue();
}

function queueSave(item, uid, immediate = false) {
  if (!uid || uid !== accountUid || !cloud) return;
  const rows = outbox(uid).filter(row => item.run || row.run || row.draft.game !== item.draft.game);
  const prior = item.run ? null : queuedDraft(item.draft.game,uid);
  if (prior?.blocked === 'draft-conflict') {
    item.blocked = prior.blocked;
    item.remote = prior.remote;
  }
  keepOutbox(uid,[...rows,item]);
  clearTimeout(saveTimer);
  if (immediate) void flushSaves();
  else saveTimer = setTimeout(flushSaves,650);
}

async function flushSaves() {
  const uid = accountUid;
  if (saving || !uid || !cloud) return;
  saving = true;
  syncFailed = false;
  renderSaveState();
  try {
    while (uid === accountUid && outbox(uid).length) {
      const item = outbox(uid).find(entry=>!entry.blocked);
      if(!item) break;
      const at = item.run?.at ?? item.draft.updatedAt;
      if (at <= resetAt) {
        keepOutbox(uid,outbox(uid).filter(entry => entry !== item));
        continue;
      }
      let result;
      try { result = item.run ? await cloud.saveRun(item.run,uid,item.draft) : await cloud.saveDraft(item.draft,uid); }
      catch(error) {
        if (error?.code === 'draft-conflict' && !item.run) {
          const latest = queuedDraft(item.draft.game,uid);
          if (latest?.draft.editor === item.draft.editor) {
            latest.blocked = 'draft-conflict';
            latest.remote = error.remote;
            keepOutbox(uid,outbox(uid));
          }
          continue;
        }
        if(!['invalid-argument','permission-denied','failed-precondition'].includes(error?.code)) throw error;
        item.blocked=true; keepOutbox(uid,outbox(uid)); continue;
      }
      keepOutbox(uid,outbox(uid).filter(entry => entry !== item));
      if (item.run?.finished && round?.id === item.run.id) {
        byId('recap-save').textContent = result ? 'New personal best · Saved' : 'Saved to your arcade journal';
      }
    }
    if (uid === accountUid) {
      retryDelay=2000;
      const blocked=outbox(uid).some(item=>item.blocked && item.blocked !== 'draft-conflict');
      byId('retry-save').hidden = !blocked;
      byId('retry-progress').hidden = !blocked;
      if(blocked) byId('account-status').textContent='Some saves need attention. Your other progress can still sync.';
    }
  } catch (error) {
    syncFailed = true;
    console.warn('Progress sync failed',error?.code ?? 'unknown');
    if (uid === accountUid) {
      byId('account-status').textContent = 'Progress is waiting to sync.';
      byId('retry-save').hidden = false;
      byId('retry-progress').hidden = false;
      if (byId('recap').open) byId('recap-save').textContent = 'Save pending. Try again when connected.';
      clearTimeout(saveTimer);
      saveTimer=setTimeout(flushSaves,retryDelay);
      retryDelay=Math.min(60000,retryDelay*2);
    }
  } finally {
    saving = false;
    renderSaveState();
    if (uid !== accountUid && accountUid) void flushSaves();
  }
}

function resumable(key) { return key === 'tiles' || key === 'cards'; }

function queuedDraft(key, uid = accountUid) {
  return uid ? outbox(uid).findLast(item => !item.run && item.draft?.game === key) : null;
}

function remoteDraft(key) { return decodeDraft(accountRecords?.drafts?.[key]); }

function findDraft(key) {
  if (!accountUid) return null;
  const queued = queuedDraft(key)?.draft;
  const remote = remoteDraft(key);
  if (!queued && outbox(accountUid).some(item => item.run && item.draft?.clearId === remote?.id &&
      item.draft?.editor === remote?.editor)) return null;
  const draft = queued ?? remote;
  return draft?.state && draft.updatedAt > resetAt ? draft : null;
}

function renderSaveState() {
  const badge = byId('game-save-state');
  const action = byId('game-save-action');
  badge.hidden = !accountUid || !round;
  action.hidden = true;
  if (badge.hidden) return;
  const draft = queuedDraft(game);
  const own = outbox(accountUid).filter(item => item.run?.id === round.id || item.draft?.id === round.id);
  if (draft?.blocked === 'draft-conflict') {
    badge.textContent = 'Two saves found';
    action.hidden = false;
    action.textContent = 'Choose save';
    action.onclick = () => chooseSave(game);
  } else if (round.practice) {
    badge.textContent = 'Practice only';
  } else if (own.length) {
    const deferred = syncFailed || !navigator.onLine || own.some(item => item.blocked);
    badge.textContent = deferred ? 'Save pending · stored on this device' : 'Syncing…';
    if (deferred) {
      action.hidden = false;
      action.textContent = 'Retry';
      action.onclick = retryProgress;
    }
  } else {
    badge.textContent = round.played && (ended || game === 'words' || (resumable(game) && round.mode === 'standard')) ?
      'Saved to your account' : 'Google account connected';
  }
}
function describeSave(draft) {
  if (!draft?.state) return 'No unfinished game';
  const detail = draft.game === 'cards' ? draft.state.moves + ' moves' : 'Score ' + draft.score;
  return detail + ' · ' + new Date(draft.updatedAt).toLocaleString();
}

function chooseSave(key) {
  const row = queuedDraft(key);
  if (row?.blocked !== 'draft-conflict') return;
  const uid = accountUid, dialog = byId('save-conflict');
  if (dialog.open) return;
  byId('save-conflict-title').textContent = 'Choose a ' + gameNames[key] + ' save';
  byId('save-device-detail').textContent = describeSave(row.draft);
  byId('save-cloud-detail').textContent = describeSave(row.remote);
  dialog.returnValue = 'cancel';
  dialog.addEventListener('close',() => {
    if (uid !== accountUid || dialog.returnValue === 'cancel') return;
    const latest = queuedDraft(key);
    if (latest !== row) return;
    if (round?.uid === uid && game === key && !byId('play').hidden && !ended) round.recorded = true;
    if (dialog.returnValue === 'device') {
      row.draft.baseRevision = draftRevision(row.remote);
      delete row.blocked;
      delete row.remote;
      keepOutbox(uid,outbox(uid));
      start(key,'standard',row.draft.seed,row.draft,null,true);
      void flushSaves();
    } else {
      accountRecords = {...accountRecords,drafts:{...accountRecords?.drafts,[key]:row.remote}};
      keepOutbox(uid,outbox(uid).filter(item => item !== row));
      const draft = row.remote?.state ? row.remote : null;
      if (draft) start(key,'standard',draft.seed,draft,null,true);
      else start(key);
    }
  },{once:true});
  dialog.showModal();
}

function renderContinue() {
  renderSaveState();
  const [draft,other] = ['cards','tiles'].map(findDraft).filter(Boolean).sort((a,b) => b.updatedAt-a.updatedAt);
  byId('continue-panel').hidden = !draft;
  if (!draft) return;
  const local = outbox(accountUid).some(item => item.draft?.id === draft.id && item.draft.updatedAt >= draft.updatedAt);
  byId('continue-title').textContent = 'Continue ' + gameNames[draft.game];
  const needsChoice = queuedDraft(draft.game)?.blocked === 'draft-conflict';
  byId('continue-game').textContent = needsChoice ? 'Choose save' : 'Resume';
  byId('continue-detail').textContent = (draft.game === 'cards' ? draft.state.moves + ' moves' : 'Score ' + draft.score) +
    ' · ' + (needsChoice ? 'Two saves found' : local ? 'Sync pending' : 'Saved ' + new Date(draft.updatedAt).toLocaleString());
  const resume = save => queuedDraft(save.game)?.blocked === 'draft-conflict' ? chooseSave(save.game) : start(save.game,'standard',save.seed,save,null,true);
  byId('continue-game').onclick = () => resume(draft);
  const alternate=byId('other-save'); alternate.hidden=!other;
  if(other){alternate.textContent=(queuedDraft(other.game)?.blocked === 'draft-conflict' ? 'Choose save for ' : 'Resume ')+gameNames[other.game];alternate.onclick=()=>resume(other);}
}
function checkpoint() {
  if (!round?.played || ended || round.mode !== 'standard' || !resumable(game) || round.uid !== accountUid || !accountUid) return;
  const snapshot = game === 'tiles' ? {board:state.board.slice(),reached:Boolean(state.reached)} :
    {...cardSnapshot(),history:structuredClone(state.history.slice(-5))};
  queueSave({draft:{game,id:round.id,score,seed:round.seed,state:snapshot,updatedAt:Date.now(),
    editor:round.editor,baseRevision:round.baseRevision,rev:crypto.randomUUID(),
    elapsed:Math.round((performance.now() - round.startedAt)/1000)}},round.uid);
}

function openGame(key) {
  if (!accountUid) {
    byId('account-status').textContent ||= 'Sign in with Google to play.';
    byId('account').focus();
    return;
  }
  if (!resumable(key)) { start(key); return; }
  if (queuedDraft(key)?.blocked === 'draft-conflict') { chooseSave(key); return; }
  const draft = findDraft(key);
  if (!draft) { start(key); return; }
  const dialog = byId('resume-dialog');
  const uid = accountUid;
  dialog.returnValue = 'cancel';
  dialog.addEventListener('close',() => {
    if (uid !== accountUid) return;
    if (dialog.returnValue === 'resume') start(key,'standard',draft.seed,draft);
    if (dialog.returnValue === 'new') {
      start(key,'standard',draft.seed,draft);
      start(key);
    }
  },{once:true});
  dialog.showModal();
}

function milestonesEarned(run) {
  const old=accountRecords??{};
  const updated=addRun(old,run);
  const earned=milestones.find(milestone=>!milestone.test(old.best??{},old.stats??{})&&
    milestone.test(updated.best??{},updated.stats??{}));
  return earned?'Milestone unlocked: '+earned.title:'';
}

function recordRound(finished) {
  if (!round?.played || round.recorded) return;
  const completed = round;
  completed.recorded = true;
  const elapsed = Math.max(0,Math.round((performance.now() - completed.startedAt) / 1000));
  const versus = game === 'memory' && completed.mode === 'versus';
  const won = game === 'words' ? state.won : game === 'memory' ? versus ? finished && state.playerScores[0] > state.playerScores[1] : state.matched.size === state.deck.length :
    game === 'cards' ? score === 52 : game === 'tiles' ? Boolean(state.reached) : Boolean(state.cleared);
  const run = { id:completed.id, game, mode:completed.mode, score:versus ? state.playerScores[0] : score,
    won, finished, at:Date.now(), elapsed };
  if (game === 'cards') run.moves = state.moves;
  if (completed.dailyDay) run.dailyDay = completed.dailyDay;
  if (versus) run.opponent = state.playerScores[1];
  const detail = versus ? 'Player 1 ' + run.score + ' · Player 2 ' + run.opponent
    : game === 'words' ? (won ? 'Solved in ' + run.score + ' / 6' : 'The word was ' + state.answer.toUpperCase()) : run.score + (game === 'memory' ? ' turns' : game === 'cards' ? ' foundation cards' : ' points');
  if (finished) {
    byId('recap-title').textContent = won ? 'Round complete' : 'Game over';
    byId('recap-result').textContent = detail + ' · ' + abbreviateTime(elapsed) + (run.moves == null ? '' : ' · ' + run.moves + ' moves');
    byId('recap-reason').textContent = status.textContent === 'Game over' ? 'You hit the wall, an obstacle, or your trail.' : status.textContent;
    byId('recap-best').textContent = completed.practice ? '' : compareRound(run,completed.previousBest);
    byId('recap-save').textContent = 'Saving round…';
    const earned = milestonesEarned(run);
    if(earned&&!completed.practice)byId('recap-result').textContent += ' · '+earned;
    if(!byId('recap').open)byId('recap').showModal();
  }
  if (completed.practice) {byId('recap-save').textContent='Practice round';return;}
  if (!completed.uid || completed.uid !== accountUid || !cloud) return;
  if (finished) byId('recap-save').textContent = 'Saving round…';
  const draft = game === 'words' ? wordDraft() : completed.mode === 'standard' && resumable(game) ? {game,clearId:completed.id,updatedAt:Date.now(),
    editor:completed.editor,baseRevision:completed.baseRevision,rev:crypto.randomUUID()} : null;
  queueSave({run,...(draft ? {draft} : {})},completed.uid,true);
}

function finish(message) {
  ended = true;
  clearTimeout(timer);
  timer = undefined;
  status.textContent = message;
  recordRound(true);
}
function snakeFrame() {
  state.direction = state.turns.shift() ?? state.direction;
  const next = snakeStep(state.body, state.direction, state.food, 16);
  if (next.dead || state.walls.has(next.body?.[0])) { finish('Game over'); return; }
  state.body = next.body;
  if (next.ate) {
    updateScore(score + 1);
    const free = Array.from({length:256}, (_, i) => i).filter(i => !state.body.includes(i) && !state.walls.has(i));
    state.food = free[Math.floor(Math.random() * free.length)];
    if (!free.length) { state.cleared = true; finish('You filled the board!'); }
  }
  if (round.mode === 'timed') {
    const now = performance.now();
    state.remaining = Math.max(0,state.remaining - (now - state.lastTick));
    state.lastTick = now;
    if (!state.remaining && !ended) finish('Time is up!');
  }
  render();
  if (!ended) timer = setTimeout(snakeFrame, snakeDelay());
}
function snakeDelay() {
  if (round.mode === 'standard') return Math.max(130,225 - score * 2.5);
  const base = {relaxed:265,expert:108,obstacles:170,timed:150}[round.mode];
  return Math.max(round.mode === 'relaxed' ? 165 : 62,base - score * 4);
}

function startSnake() {
  controls.querySelector('.primary').textContent='Pause';
  status.textContent='';
  round.played=true;
  state.lastTick=performance.now();
  snakeFrame();
}

function animateTiles(previous,next) {
  if (preferences.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const destinations = board.querySelectorAll('.tile-grid .cell');
  const bounds = board.getBoundingClientRect();
  for (const {from,to} of next.motions) {
    if (from === to || !previous[from]?.element) continue;
    const {element,rect} = previous[from];
    const target = destinations[to].getBoundingClientRect();
    const ghost = element.cloneNode(true);
    ghost.classList.add('transition-tile');
    ghost.classList.remove('cell');
    ghost.setAttribute('aria-hidden','true');
    Object.assign(ghost.style,{left:rect.left-bounds.left+'px',top:rect.top-bounds.top+'px',width:rect.width+'px',height:rect.height+'px'});
    board.querySelector('.tile-grid').append(ghost);
    ghost.animate([{transform:'translate(0,0)',opacity:.86},
      {transform:'translate('+(target.left-rect.left)+'px,'+(target.top-rect.top)+'px)',opacity:.2}],
      {duration:145,easing:'ease-out'}).finished.then(() => ghost.remove(),() => {});
  }
}

function directional(direction) {
  if (ended) return;
  if (game === 'snake') {
    if (direction !== state.direction || state.turns.length) {
      if (!queueSnakeTurn(state.turns,state.direction,direction)) return;
    }
    if (!timer) startSnake();
  }
  if (game === 'tiles') {
    const next = slide(state.board, direction);
    if (next.changed) {
      const previous = [...board.querySelectorAll('.tile-grid .cell')].map(element => ({element,rect:element.getBoundingClientRect()}));
      round.played = true;
      state.board = spawn(next.board,state.random);
      state.merged = next.points > 0;
      updateScore(score + next.points);
      render();
      animateTiles(previous,next);
    }
    if (state.board.includes(2048) && !state.reached) {
      state.reached = true;
      status.textContent = 'You reached 2048!';
    }
    if (Object.keys(directions).every(key => !slide(state.board,key).changed)) finish('No moves left');
    else if (next.changed) checkpoint();
  }
}
function flip(index) {
  if (ended || state.locked || state.matched.has(index) || state.open.includes(index)) return;
  round.played = true;
  state.open.push(index);
  if (state.open.length === 2) {
    const [first, second] = state.open;
    const matching = state.deck[first] === state.deck[second];
    updateScore(score + 1, false);
    if (matching) {
      state.matched.add(first).add(second);
      state.open = [];
      state.playerScores[state.turn]++;
      if (state.matched.size === state.deck.length) {
        updateScore(score);
        const [one,two] = state.playerScores;
        finish(round.mode === 'versus' ? one === two ? 'It’s a tie!' : 'Player ' + (one > two ? 1 : 2) + ' wins!' : 'You found every pair!');
      }
    } else {
      state.locked = true;
      const memoryBoard = state;
      timer = setTimeout(() => {
        if (state !== memoryBoard) return;
        state.open = [];
        state.locked = false;
        if (round.mode === 'versus') state.turn = 1 - state.turn;
        const restore = board.contains(document.activeElement);
        render();
        if (restore) board.querySelectorAll('button')[index]?.focus({preventScroll:true});
      }, 700);
    }
  }
  render();
  board.querySelectorAll('button')[index]?.focus({preventScroll:true});
}
function rememberCards(previous) {
  round.played = true;
  state.history.push(previous);
  if (state.history.length > 100) state.history.shift();
  state.moves++;
  state.hint = null;
}
function cardSnapshot() {
  const {stock,piles,waste,foundations,moves} = state;
  return structuredClone({stock,piles,waste,foundations,moves});
}
function draw() {
  if (ended || (!state.stock.length && !state.waste.length)) return;
  rememberCards(cardSnapshot());
  state.selected = null;
  drawCard(state);
  checkpoint();
  render();
}
function undoCard() {
  if (ended || !state.history.length) return;
  Object.assign(state,state.history.pop(),{selected:null,hint:null});
  updateScore(state.foundations.reduce((sum,pile) => sum + pile.length,0),false);
  status.textContent = 'Last move undone.';
  checkpoint();
  render();
}
function hintCard() {
  if (ended) return;
  const positions = state.piles.flatMap((pile,p) => pile.flatMap((card,index) => card.up ? [{type:'pile',pile:p,index}] : []));
  if (state.waste.length) positions.unshift({type:'waste'});
  const targets = [
    ...state.foundations.map((_,pile) => ({type:'foundation',pile})),
    ...state.piles.map((_,pile) => ({type:'pile',pile})),
  ];
  for (const to of targets) for (const from of positions) {
    if (!solitaireMove(cardSnapshot(),from,to)) continue;
    state.hint = to;
    state.selected = from;
    status.textContent = to.type === 'foundation' ? 'Move the highlighted card to its suit foundation.' :
      'Move the highlighted card or stack to the outlined column.';
    render();
    return;
  }
  status.textContent = state.stock.length || state.waste.length ? 'Try drawing from the stock.' : 'No legal moves found. Try undoing a move or starting a new deal.';
}
function commitCardMove(from, to) {
  if (ended || to.type === 'waste') return false;
  const before = cardSnapshot();
  if (!solitaireMove(state,from,to)) return false;
  rememberCards(before);
  state.selected = null;
  const total = state.foundations.reduce((sum,pile) => sum + pile.length,0);
  updateScore(total);
  if (total === 52) finish('You cleared the deck!');
  else checkpoint();
  return true;
}

function selectCard(target, selectable) {
  if (ended) return;
  if (!state.selected || !commitCardMove(state.selected,target)) {
    state.selected = selectable ? target : null;
    const source = target.type === 'waste' ? state.waste.at(-1) : state.piles[target.pile]?.[target.index];
    if (selectable && source) commitCardMove(target,{type:'foundation',pile:source.s});
  }
  render();
}

const cardTargets = new WeakMap();
let cardDrag, ignorePointerClick = false;
board.addEventListener('pointerdown',event => {
  ignorePointerClick = false;
  const element = event.target.closest('.face');
  const source = cardTargets.get(element);
  if (!event.isPrimary || event.button !== 0 || ended || !source || source.type === 'foundation') return;
  cardDrag = {element,source,pointerId:event.pointerId,x:event.clientX,y:event.clientY,session:round};
  element.setPointerCapture(event.pointerId);
});
function dropTarget(event) {
  const hit = document.elementFromPoint(event.clientX,event.clientY);
  return hit?.closest('.pile') ?? hit?.closest('.playing-card');
}
board.addEventListener('pointermove',event => {
  if (cardDrag?.pointerId !== event.pointerId || round !== cardDrag.session) return;
  const drag = cardDrag;
  if (!drag.ghost && Math.hypot(event.clientX-drag.x,event.clientY-drag.y) >= 7) {
    const bounds = drag.element.getBoundingClientRect();
    drag.ghost = drag.element.cloneNode(true);
    drag.ghost.classList.add('drag-preview');
    drag.ghost.setAttribute('aria-hidden','true');
    drag.ghost.tabIndex = -1;
    Object.assign(drag.ghost.style,{width:bounds.width+'px',height:bounds.height+'px'});
    board.append(drag.ghost);
  }
  if (!drag.ghost) return;
  drag.ghost.style.transform = 'translate(' + (event.clientX-16) + 'px,' + (event.clientY-20) + 'px)';
  drag.highlight?.classList.remove('drop-target');
  drag.highlight = dropTarget(event);
  drag.highlight?.classList.add('drop-target');
});
function endCardDrag(event, cancelled) {
  if (cardDrag?.pointerId !== event.pointerId) return;
  const {ghost,highlight,source,session} = cardDrag;
  cardDrag = null;
  ghost?.remove();
  highlight?.classList.remove('drop-target');
  if (!ghost) return;
  ignorePointerClick = !cancelled;
  const destination = cancelled ? null : cardTargets.get(dropTarget(event));
  if (destination && round === session && commitCardMove(source,destination)) render();
}
board.addEventListener('pointerup',event => endCardDrag(event,false));
board.addEventListener('pointercancel',event => endCardDrag(event,true));
board.addEventListener('lostpointercapture',event => endCardDrag(event,true));
board.addEventListener('click',event => {
  if (!ignorePointerClick || !event.detail) return;
  ignorePointerClick = false;
  event.stopImmediatePropagation();
},true);
const rankLabel = card => ['A','2','3','4','5','6','7','8','9','10','J','Q','K'][card.rank-1];
const suitNames = ['spades','hearts','clubs','diamonds'];
const pipLayouts = {
  2:[[50,23],[50,77]],3:[[50,23],[50,50],[50,77]],
  4:[[29,23],[71,23],[29,77],[71,77]],
  5:[[29,23],[71,23],[50,50],[29,77],[71,77]],
  6:[[29,23],[71,23],[29,50],[71,50],[29,77],[71,77]],
  7:[[29,23],[71,23],[29,50],[71,50],[29,77],[71,77],[50,36]],
  8:[[29,23],[71,23],[29,50],[71,50],[29,77],[71,77],[50,36],[50,64]],
  9:[[29,23],[71,23],[29,41],[71,41],[29,59],[71,59],[29,77],[71,77],[50,50]],
  10:[[29,23],[71,23],[29,41],[71,41],[29,59],[71,59],[29,77],[71,77],[50,32],[50,68]],
};
const court = {
  J:'<path d="M22 79 31 51 41 46 38 34 50 24 62 34 59 46 69 51 78 79Z"/><path d="m38 34 8-12 19 7-8 6M31 51 68 78M69 51 32 78"/>',
  Q:'<path d="m22 79 9-25 11-7-3-11 5-9 12-2 7 9-4 13 10 7 9 25Z"/><path d="m36 30 2-11 8 6 4-10 4 10 8-6 2 11M31 59l19 14 19-14"/>',
  K:'<path d="m22 79 10-25 11-6-4-13 4-8h14l4 8-4 13 11 6 10 25Z"/><path d="m37 30-2-13 10 8 5-12 5 12 10-8-2 13M30 55l40 24M74 35v32m-6-24h12"/>',
};
function addCard(parent, card, target, fallback, action) {
  const selected = state.selected && Object.keys(target).every(key => state.selected[key] === target[key]);
  const hint = state.hint?.type === target.type && state.hint?.pile === target.pile &&
    (target.type === 'foundation' || target.index === undefined || target.index === state.piles[target.pile].length - 1);
  const back = !card && fallback === '◆';
  const element = button(card || back ? '' : fallback,action,
    'playing-card ' + (card ? 'face ' + (card.s % 2 ? 'red' : '') : back ? 'card-back' : 'card-slot') + (selected ? ' selected' : '') + (hint ? ' hint-target' : ''));
  if (card) {
    const rank = rankLabel(card);
    const faceName = {A:'Ace',J:'Jack',Q:'Queen',K:'King'}[rank] ?? rank;
    element.setAttribute('aria-label',faceName + ' of ' + suitNames[card.s]);
    const pip = (x,y,size) => '<text x="' + x + '" y="' + y + '" font-size="' + size + '">' + card.suit + '</text>';
    const art = card.rank === 1 ? pip(50,51,57) : card.rank > 10
      ? '<rect x="16" y="14" width="68" height="72" rx="8" class="court-frame"/><g class="court-art">' + court[rank] + '</g>' + pip(50,60,19)
      : pipLayouts[card.rank].map(([x,y]) => pip(x,y,17)).join('');
    element.innerHTML = '<span class="card-index">' + rank + '<i>' + card.suit + '</i></span>' +
      '<svg class="card-art" viewBox="0 0 100 100" aria-hidden="true">' + art + '</svg>' +
      '<span class="card-index card-index-bottom">' + rank + '<i>' + card.suit + '</i></span>';
  } else if (back) {
    element.setAttribute('aria-label','Face-down card');
  } else {
    element.setAttribute('aria-label',target.type === 'foundation' ? suitNames[target.pile] + ' foundation' : target.type === 'waste' ? 'Empty discard pile' : 'Empty tableau column');
  }
  cardTargets.set(element,target);
  parent.append(element);
}
function render() {
  const previousSnake = game === 'snake' ? board.querySelector('.snake') : null;
  if(!previousSnake)board.replaceChildren();
  const milestone = byId('milestone');
  if (game === 'blocks') { milestone.textContent = 'Lines ' + state.lines + ' · Level ' + state.level; drawBlocks(); return; }
  if (game === 'words') { milestone.textContent = round.practice ? 'Practice' : round.dailyDay; drawWords(); return; }
  milestone.textContent = game === 'tiles' ? 'Highest tile ' + Math.max(...state.board) :
    game === 'memory' ? round.mode === 'versus' ? 'Player ' + (state.turn + 1) + ' · ' + state.playerScores.join(' : ') : 'Pairs ' + state.matched.size / 2 + ' / ' + state.deck.length / 2 :
    game === 'cards' ? 'Moves ' + state.moves + ' · Deck ' + state.stock.length :
    round.mode === 'timed' ? 'Time ' + abbreviateTime(Math.ceil(state.remaining / 1000)) :
    'Speed ' + (1 + Math.floor(Math.min(score,22) / 4));
  if (game === 'snake') {
    const area=previousSnake??grid(16,'snake');
    if(!previousSnake) for(let i=0;i<256;i++)cell(area);
    const fresh=new Map(state.body.map((index,part)=>[index,part===0?'head':'body']));
    for(const index of state.walls)fresh.set(index,'wall');
    if(Number.isInteger(state.food))fresh.set(state.food,'food');
    for(const index of new Set([...(state.painted??[]),...fresh.keys()])) {
      const tile=area.children[index],kind=fresh.get(index);
      tile.className='cell'+(kind?' '+kind:'');
      if(kind==='head')tile.dataset.direction=state.direction;
      if(kind==='body')tile.style.setProperty('--trail',Math.max(.46,1-state.body.indexOf(index)/state.body.length*.54));
    }
    state.painted=[...fresh.keys()];
  }
  if (game === 'tiles') {
    const area = grid(Math.sqrt(state.board.length),state.merged ? 'tile-grid merged' : 'tile-grid');
    state.board.forEach(value => {
      const tile = cell(area,value || '',value ? 'number' : '');
      if (value) tile.dataset.value = value;
    });
  }
  if (game === 'memory') {
    const area = grid(state.deck.length >= 24 ? 6 : 4,'memory');
    state.deck.forEach((value,i) => {
      const matched = state.matched.has(i);
      const visible = matched || state.open.includes(i);
      const card = button('', () => flip(i), 'cell memory-card' + (visible ? ' revealed' : '') + (matched ? ' matched' : ''));
      const symbol = document.createElement('span');
      symbol.textContent = visible ? value : '◈';
      const ornament=document.createElement('i');
      ornament.textContent=visible?'✧':'✦';
      ornament.setAttribute('aria-hidden','true');
      card.append(ornament);
      card.dataset.symbol = visible ? value : '';
      card.append(symbol);
      card.setAttribute('aria-label', 'Card ' + (i+1) + (visible ? ' ' + value : ' hidden'));
      card.setAttribute('aria-disabled', String(matched));
      area.append(card);
    });
  }
  if (game === 'cards') {
    const upper = grid(7,'cards');
    upper.append(button(state.stock.length ? 'Draw' : '↻',draw));
    const waste = {type:'waste'};
    addCard(upper,state.waste.at(-1),waste,'—',() => selectCard(waste,state.waste.length > 0));
    upper.append(document.createElement('span'));
    state.foundations.forEach((pile,i) => {
      const target = {type:'foundation',pile:i};
      addCard(upper,pile.at(-1),target,suits[i],() => selectCard(target,false));
    });
    const lower = grid(7,'cards tableau');
    lower.style.marginTop = '.75rem';
    state.piles.forEach((pile,i) => {
      const column = document.createElement('div');
      column.className = 'pile';
      cardTargets.set(column,{type:'pile',pile:i});
      lower.append(column);
      if (!pile.length) addCard(column,null,{type:'pile',pile:i},'—',() => selectCard({type:'pile',pile:i},false));
      pile.forEach((card,index) => {
        const target = {type:'pile',pile:i,index};
        addCard(column,card.up ? card : null,target,'◆',() => {
          if (card.up) selectCard(target,true);
        });
      });
    });
  }
}
function start(key, mode = 'standard', seed = crypto.getRandomValues(new Uint32Array(1))[0], draft = null, dailyDay = null, resumeLocal = false) {
  if (!accountUid) return;
  if (key === 'words' && !byId('play').hidden && game === 'words') return;
  if (key === 'words') { const daily = dailySolitaire(); mode='daily'; dailyDay=daily.day; draft=findWordDraft(daily.day); }
  if (mode === 'standard' && queuedDraft(key)?.blocked === 'draft-conflict') { chooseSave(key); return; }
  const local = queuedDraft(key)?.draft;
  const sameBoard = game === key && round?.uid === accountUid && !byId('play').hidden;
  const continuing = resumeLocal && local === draft && draft?.editor;
  const replacingEditor = !draft && sameBoard && round.baseRevision !== undefined ? round : null;
  const editor = continuing || replacingEditor?.editor || crypto.randomUUID();
  const baseRevision = continuing ? draft.baseRevision : replacingEditor ? replacingEditor.baseRevision :
    draftRevision(draft ?? remoteDraft(key));
  if (!byId('play').hidden) recordRound(false);
  unlockAudio();
  clearInterval(timer);
  clearTimeout(timer);
  timer = undefined;
  game = key;
  byId('play').dataset.game = key;
  const previousBest = accountRecords?.stats?.[key + '_' + mode]?.best ??
    (mode === 'standard' ? accountRecords?.best?.[key] : null);
  round = {previousBest,editor,baseRevision,uid:accountUid,id:draft?.id ?? crypto.randomUUID(),mode,seed,dailyDay,played:Boolean(draft),recorded:false,
    startedAt:performance.now() - (draft?.elapsed ?? 0)*1000};
  if(byId('recap').open)byId('recap').close();
  byId('block-start-row').hidden = key !== 'blocks';
  byId('block-start-row').replaceChildren();
  byId('replay').hidden = key !== 'cards';
  byId('restart').hidden = key === 'words';
  byId('recap-again').hidden = false;
  byId('end-round').hidden = key === 'words';
  const modeChoices = ['cards','words'].includes(key) ? { [mode]:modes[key][mode] } : modes[key];
  modeSelect.replaceChildren(...Object.entries(modeChoices).map(([id,label]) => new Option(label,id,id === mode,id === mode)));
  byId('mode-label').hidden = modeSelect.options.length < 2;
  ended = false;
  moveDirection = ['snake','tiles'].includes(key) ? directional : null;
  board.replaceChildren();
  board.className = 'board-' + key;
  board.classList.toggle('swipe',Boolean(moveDirection));
  showScreen('play');
  byId('game-title').textContent = mode === 'daily' && key !== 'words' ? modes[key].daily : games[key].title;
  byId('help').textContent = explanations[key];
  status.textContent = '';
  controls.replaceChildren();
  if (moveDirection) for (const direction of ['left','up','down','right']) {
    const arrow = button({left:'←',up:'↑',down:'↓',right:'→'}[direction], () => directional(direction), 'arrow');
    arrow.setAttribute('aria-label',direction);
    controls.append(arrow);
  }
  if (key === 'snake') {
    state = {body:[136,135,134], direction:'right',turns:[],food:141,
      walls:mode === 'obstacles' ? obstacles : new Set(),remaining:60000};
    const pause = button('Start', () => {
      if (ended) return;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
        status.textContent = 'Paused';
        pause.textContent = 'Resume';
      } else {
        startSnake();
      }
    }, 'primary');
    controls.append(pause);
  }
  if (key === 'tiles') {
    const size = mode === 'compact' ? 3 : mode === 'large' ? 5 : 4;
    const random = mode === 'daily' ? seededRandom(seed) : Math.random;
    state = {...(draft?.state ?? {board:spawn(spawn(Array(size ** 2).fill(0),random),random)}),random};
  }
  if (key === 'cards') {
    state = {...(draft?.state ?? {...deal(seededRandom(seed)),moves:0}),history:structuredClone(draft?.state?.history ?? [])};
    controls.append(button('Hint',hintCard),button('Undo',undoCard));
  }
  if (key === 'memory') {
    const selected = (symbolSets[mode === 'daily' ? 'planets' : preferences.memory] ?? symbolSets.planets).slice(0,mode === 'relaxed' ? 6 : mode === 'expert' ? 12 : mode === 'grand' ? 15 : mode === 'mega' ? 18 : 8);
    state = {deck:shuffle([...selected,...selected],mode === 'daily' ? seededRandom(seed) : Math.random),open:[],matched:new Set(),locked:false,turn:0,playerScores:[0,0]};
  }
  if (key === 'blocks') {
    state = newBlocks();
    controls.append(button('←',()=>blockAction('left')),button('↓',()=>blockAction('down')),button('→',()=>blockAction('right')),
      button('Rotate',()=>blockAction('rotate')),button('Drop',()=>blockAction('drop')));
    byId('block-start-row').append(button('Start',toggleBlocks,'block-toggle'));
  }
  if (key === 'words') {
    state = {answer:dailyWord(dailyDay),guesses:draft?.state?.guesses ?? [],typed:'',won:Boolean(draft?.state?.won),loading:false};
    ended = state.won || state.guesses.length === 6;
    if (ended) {
      status.textContent = state.won ? 'Daily word solved!' : 'The word was ' + state.answer.toUpperCase();
      byId('recap-title').textContent = state.won ? 'Round complete' : 'Game over';
      byId('recap-result').textContent = state.won ? 'Solved in '+state.guesses.length+' / 6' : status.textContent;
      byId('recap-reason').textContent = status.textContent;
      byId('recap-best').textContent = '';
      byId('recap-save').textContent='Today’s result is saved.';
      byId('recap').showModal();
    }
    void loadDictionary();
  }
  renderSaveState();
  updateScore(draft?.score ?? 0,false);
  render();
  if(key==='words'){board.tabIndex=-1;board.focus({preventScroll:true});}
  else if(key==='blocks')byId('block-start-row').querySelector('button').focus({preventScroll:true});
  else byId('back').focus();
}
for (const [key,{title,symbol,description}] of Object.entries(games)) {
  const tile = button('', () => openGame(key), 'game game-' + key);
  tile.setAttribute('aria-disabled','true');
  const art = document.createElement('span');
  art.className = 'game-art';
  art.setAttribute('aria-hidden','true');
  tile.append(art);
  for (const [tag,value] of [['b',symbol],['strong',title],['small',description]]) {
    const label = document.createElement(tag);
    label.textContent = value;
    tile.append(label);
  }
  byId('games').append(tile);
}
byId('show-help').addEventListener('click', () => {
  if (game === 'blocks' && timer) toggleBlocks();
  if (game === 'snake' && timer && !ended) controls.querySelector('.primary')?.click();
  byId('how-to').showModal();
});
modeSelect.addEventListener('change',() => { const {day,seed}=dailySolitaire();
  if(modeSelect.value==='daily') start(game,'daily',seed,null,day); else start(game,modeSelect.value); });
byId('restart').addEventListener('click', () => round.mode === 'daily' ? start(game,'daily',round.seed,null,round.dailyDay) : start(game,round.mode));
function showScreen(screen,updateHistory=true) {
  for (const id of ['lobby','profile','results','owner-panel','play']) byId(id).hidden = id !== screen;
  if(updateHistory&&screen!=='play') {const path=screen==='lobby'?'#arcade':'#'+screen; if(location.hash!==path) history.pushState(null,'',path);}
}
function leavePlay() {
  if (byId('play').hidden) return;
  for(const id of ['recap','how-to','save-conflict'])if(byId(id).open)byId(id).close();
  if (game === 'words') { if (!ended) persistWord(); }
  else if (round.mode === 'standard' && resumable(game) && round.uid && round.uid === accountUid) checkpoint();
  else recordRound(false);
  clearTimeout(timer);
  timer = undefined;
  moveDirection = null;
  void flushSaves();
}
function navigate(screen) {
  leavePlay();
  showScreen(screen);
  if (screen === 'lobby') byId('games').querySelector('button').focus();
}
byId('back').addEventListener('click',() => navigate('lobby'));
for (const link of document.querySelectorAll('.home-nav')) link.addEventListener('click',() => navigate('lobby'));
byId('daily-game').addEventListener('click',() => {
  if (!accountUid) return;
  const {day,seed} = dailySolitaire();
  start('cards','daily',seed,null,day);
});
byId('rotating-daily').addEventListener('click',() => {
  const {day,seed,game}=rotatingChallenge(); start(game,'daily',seed,null,day);
});
byId('recap-again').addEventListener('click',()=>{
  byId('recap').close();
  if(game==='words'){startWordPractice();return;}
  byId('restart').click();
});
byId('recap-close').addEventListener('click',()=>byId('recap').close());
byId('end-round').addEventListener('click',()=>{
  if(ended)return; round.played=true; finish('Round ended');
});
byId('recap-results').addEventListener('click',()=>{byId('recap').close();navigate('results');});
byId('results-nav').addEventListener('click',() => { if (accountUid) navigate('results'); });
byId('game-settings').addEventListener('click',() => { if (accountUid) {navigate('profile');byId('profile-game-settings').open=true;} });
for (const tab of document.querySelectorAll('[data-results]')) tab.addEventListener('click',() => {
  for (const item of document.querySelectorAll('[data-results]')) item.setAttribute('aria-pressed',String(tab === item));
  for (const view of ['summary','journal','activity']) byId('results-' + view).hidden = tab.dataset.results !== view;
});
byId('profile-nav').addEventListener('click',() => { if (accountUid) navigate('profile'); });
byId('owner-nav').addEventListener('click',() => { if (ownerAllowed) navigate('owner-panel'); });
byId('replay').addEventListener('click',() => start('cards',round.mode,round.seed,null,round.dailyDay));
function retryProgress() {
  if(!accountUid) return;
  const entries=outbox(accountUid);
  for(const entry of entries) if(entry.blocked !== 'draft-conflict') delete entry.blocked;
  keepOutbox(accountUid,entries);
  void flushSaves();
}
byId('retry-save').addEventListener('click',retryProgress);
byId('retry-progress').addEventListener('click',retryProgress);
window.addEventListener('hashchange',()=>{
  const screen=location.hash.slice(1);
  if(screen==='owner-panel'&&ownerAllowed) {leavePlay();showScreen(screen,false);return;}
  if(accountUid&&['results','profile'].includes(screen)){leavePlay();showScreen(screen,false);return;}
  if(screen==='arcade'||!screen){leavePlay();showScreen('lobby',false);}
});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden||byId('play').hidden||!timer)return;
  if(game==='snake')controls.querySelector('.primary')?.click();
  if(game==='blocks')toggleBlocks();
});
window.addEventListener('online',flushSaves);
window.addEventListener('offline',renderSaveState);
window.addEventListener('pagehide',() => {
  if (byId('play').hidden) return;
  if (game === 'words') { if (!ended) persistWord(); }
  else if (resumable(game) && round.mode === 'standard') checkpoint();
  else recordRound(false);
});
document.addEventListener('keydown', event => {
  if(byId('recap').open || byId('save-conflict').open || byId('resume-dialog').open)return;
  if (!byId('play').hidden && !byId('how-to').open && event.target !== modeSelect) {
    if (game === 'blocks') {
      const key = {ArrowLeft:'left',ArrowRight:'right',ArrowDown:'down',ArrowUp:'rotate',' ':'drop',z:'rotateBack',p:'pause',Escape:'pause'}[event.key];
      if (key && (timer || key==='pause') && !(event.key===' '&&event.target.closest?.('button'))) {event.preventDefault(); if(key==='pause') toggleBlocks(); else blockAction(key);}
      return;
    }
    if (game === 'words' && (event.key === 'Backspace' || /^[a-z]$/i.test(event.key) || (event.key === 'Enter' && !event.target.closest?.('button')))) {
      event.preventDefault(); void enterWord(event.key); return;
    }
  }
  const direction = event.key.startsWith('Arrow') ? event.key.slice(5).toLowerCase() : null;
  if (!direction || !moveDirection || byId('how-to').open || event.target === modeSelect) return;
  event.preventDefault();
  moveDirection(direction);
});
let pointer;
board.addEventListener('pointerdown', event => {
  if (!moveDirection || !event.isPrimary) return;
  pointer = [event.clientX,event.clientY];
  board.setPointerCapture(event.pointerId);
});
board.addEventListener('pointercancel', () => { pointer = null; });
board.addEventListener('pointerup', event => {
  if (!pointer || !moveDirection || !event.isPrimary) return;
  const [x,y] = pointer;
  pointer = null;
  const dx = event.clientX-x, dy = event.clientY-y;
  if (Math.max(Math.abs(dx),Math.abs(dy)) < 20) return;
  moveDirection(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up');
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline setup failed',error));

import('./cloud.mjs?v=18').then(module => {
  cloud = module;
  const account = byId('account');
  account.hidden = false;
  cloud.connectAccount(account,byId('account-status'),(progress,uid,lastReset = 0) => {
    const changed = uid !== accountUid;
    if (changed && byId('save-conflict').open) byId('save-conflict').close();
    accountRecords = progress;
    accountUid = uid;
    refreshDisplayPreferences();
    if(changed&&uid&&['#results','#profile'].includes(location.hash))showScreen(location.hash.slice(1),false);
    resetAt = lastReset;
    byId('profile-nav').hidden = !uid;
    byId('results-nav').hidden = !uid;
    byId('daily-game').hidden = !uid;
    byId('rotating-daily').hidden = !uid;
    const today = rotatingChallenge();
    const daily = progress?.journal?.filter(run=>run.dailyDay===today.day) ?? [];
    const badge = game => daily.some(run=>run.game===game&&run.finished&&run.won) ? ' · Cleared' : daily.some(run=>run.game===game) ? ' · Attempted' : ' · New';
    byId('daily-game').textContent = 'Daily Solitaire' + badge('cards');
    byId('rotating-daily').textContent = (today.game === 'memory' ? 'Daily Memory' : 'Daily 2048') + badge(today.game);
    renderContinue();
    byId('retry-progress').hidden = !uid || !outbox(uid).length;
    for (const tile of document.querySelectorAll('.game')) tile.setAttribute('aria-disabled',String(!uid));
    if (!uid && (!byId('results').hidden || !byId('profile').hidden || !byId('play').hidden)) navigate('lobby');
    if (uid && changed) void flushSaves();
    if (game !== undefined && !byId('play').hidden) updateScore(score,false);
  });
  cloud.connectExtras();
  cloud.connectProfile(allowed => {
    ownerAllowed = allowed;
    if(allowed&&location.hash==='#owner-panel')showScreen('owner-panel',false);
    byId('owner-nav').hidden = !allowed;
    if (!allowed && !byId('owner-panel').hidden) navigate('lobby');
  });
}).catch(() => { byId('account-status').textContent = 'Sign-in is unavailable. Reconnect to play.'; });

function toggleBlocks() {
  if (ended) return;
  const control = byId('block-start-row').querySelector('.block-toggle');
  if(!control)return;
  if (timer) {
    clearTimeout(timer); timer=undefined;
    control.textContent='Resume';
    status.textContent='Paused';
    return;
  }
  control.textContent='Pause';
  if(document.activeElement===control){board.tabIndex=-1;board.focus({preventScroll:true});}
  status.textContent='';
  round.played=true;
  scheduleBlockTick(true);
}
function scheduleBlockTick(first = false) {
  const grounded = blockGrounded(state);
  const delay = grounded ? (state.lockResets >= 8 ? 0 : 450) :
    Math.max(85,(first ? 1050 : 800)*(.83**(state.level-1)));
  timer = setTimeout(() => {
    timer = undefined;
    blockAction(grounded ? 'lock' : 'tick',true);
  },delay);
}
function blockAction(action,tick=false) {
  if(ended||(!timer&&!tick)) return;
  const previous=state.lines;
  const wasGrounded=blockGrounded(state);
  const moved=moveBlocks(state,action);
  if(moved || tick) {
    const grounded=blockGrounded(state);
    const replaced=action==='drop'||action==='lock';
    if(replaced || (!wasGrounded && action==='tick')) state.lockResets=0;
    else if(wasGrounded) state.lockResets=(state.lockResets ?? 0)+1;
    if(tick || replaced || grounded!==wasGrounded || grounded) {
      clearTimeout(timer);
      if(!state.over) scheduleBlockTick();
    }
  }
  if(!moved) return;
  if(state.lines>previous) {
    state.flareUntil=performance.now()+450;
    status.textContent=(state.lines-previous)+' cleared · '+state.lines+' total';
  }
  updateScore(state.score);
  if(state.over) finish('Stack reached the top');
  render();
}
function miniBlock(type,label) {
  const section=document.createElement('div');
  section.className='block-preview';
  section.textContent=label;
  if(!type)return section;
  const preview=document.createElement('div');
  preview.className='mini-block';
  const cells=new Set(blockCells({type,x:0,y:0,rotation:0}).map(([x,y])=>y*4+x));
  for(let i=0;i<16;i++) cell(preview,'',cells.has(i)?'cube cube-'+type:'cube empty');
  section.append(preview);
  return section;
}
function drawBlocks() {
  const layout=document.createElement('div');
  layout.className='block-layout';
  const field=document.createElement('div');
  field.className='block-field'+(state.flareUntil>performance.now()?' block-flare':'');
  const live=new Set(blockCells(state.piece).map(([x,y])=>y*10+x));
  const shadow=new Set(blockCells(landing(state)).map(([x,y])=>y*10+x));
  for(let i=0;i<200;i++) {
    const type=live.has(i)?state.piece.type:state.board[Math.floor(i/10)][i%10];
    cell(field,'',type?'cube cube-'+type:shadow.has(i)?'cube ghost ghost-'+state.piece.type:'cube empty');
  }
  const side=document.createElement('aside');
  const level=document.createElement('div');
  level.className='block-level';level.textContent='LVL '+state.level;side.append(level);
  side.append(miniBlock(state.queue[0],'Up next'),miniBlock(state.queue[1],'On deck'));
  layout.append(field,side);
  board.append(layout);
}

let dictionaryPromise;
function loadDictionary() {
  dictionaryPromise ??= fetch('./words.txt?v=18').then(response=>{
    if(!response.ok) throw Error('Word list unavailable');
    return response.text();
  }).then(text=>new Set([...wordAnswers,...text.split(/\s+/)]),()=>{
    dictionaryPromise=undefined;
    return new Set(wordAnswers);
  });
  return dictionaryPromise;
}
function findWordDraft(day) {
  const local=outbox(accountUid).filter(item=>item.draft?.game==='words').at(-1)?.draft;
  const remote=accountRecords?.drafts?.words;
  const draft=(local?.updatedAt??0)>(remote?.updatedAt??0)?local:remote;
  return draft?.day===day&&draft.updatedAt>resetAt?draft:null;
}
function wordDraft() {
  return {game:'words',id:round.id,day:round.dailyDay,score,updatedAt:Date.now(),state:{guesses:state.guesses.slice(),won:state.won}};
}
function persistWord() {
  if(!round.practice && round.played && round.uid===accountUid) queueSave({draft:wordDraft()},round.uid,true);
}
async function enterWord(key) {
  if(ended||state.loading)return;
  if(key==='Backspace') state.typed=state.typed.slice(0,-1);
  else if(key==='Enter') {
    if(state.typed.length!==5) {status.textContent='Enter five letters.';return;}
    const active=state;
    state.loading=true;
    const dictionary=await loadDictionary();
    if(state!==active||byId('play').hidden)return;
    state.loading=false;
    if(!dictionary) {status.textContent='Reconnect to load the word list.';return;}
    if(!dictionary.has(state.typed)) {status.textContent='That word is not in the word list. Edit it and try again.';return;}
    state.guesses.push(state.typed);
    state.won=state.typed===state.answer;
    state.typed='';
    round.played=true;
    updateScore(state.guesses.length,false);
    if(state.won||state.guesses.length===6) finish(state.won?'Daily word solved!':'No guesses left.');
    else persistWord();
  } else if(/^[a-z]$/i.test(key)&&state.typed.length<5) state.typed+=key.toLowerCase();
  if(!ended) status.textContent='';
  render();
}
function startWordPractice() {
  const index=crypto.getRandomValues(new Uint32Array(1))[0]%wordAnswers.length;
  state={answer:wordAnswers[index],guesses:[],typed:'',won:false,loading:false};
  round={...round,id:crypto.randomUUID(),played:false,recorded:false,practice:true,startedAt:performance.now()};
  ended=false;
  status.textContent='Practice word. Daily progress stays saved.';
  updateScore(0,false);
  render();
  board.focus({preventScroll:true});
}

function drawWords() {
  const area=grid(5,'word-board');
  const priority={absent:1,present:2,correct:3};
  const letters={};
  for(let row=0;row<6;row++) {
    const guess=state.guesses[row];
    const grades=guess?gradeGuess(guess,state.answer):[];
    for(let i=0;i<5;i++) {
      const letter=(guess??(row===state.guesses.length?state.typed:''))[i];
      const grade=grades[i];
      const tile=cell(area,letter?.toUpperCase()??'',grade?'word-'+grade:'');
      if(grade) {
        tile.setAttribute('aria-label',letter+' '+grade);
        if(!letters[letter]||priority[grade]>priority[letters[letter]]) letters[letter]=grade;
      }
    }
  }
  controls.replaceChildren();
  const keyboard=document.createElement('div');
  keyboard.className='word-keyboard';
  for(const keys of ['qwertyuiop'.split(''),'asdfghjkl'.split(''),['Enter',...'zxcvbnm','Backspace']]) {
    const row=document.createElement('div');
    for(const key of keys) {
      const element=button(key==='Backspace'?'⌫':key.toUpperCase(),()=>{void enterWord(key);board.focus({preventScroll:true});},letters[key]?'word-'+letters[key]:'');
      if(key==='Backspace')element.setAttribute('aria-label','Backspace');
      row.append(element);
    }
    keyboard.append(row);
  }
  controls.append(keyboard);
}
