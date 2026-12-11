import {modes} from './arcade.mjs?v=9';
import {directions, shuffle, slide, spawn, snakeStep, deal, suits, solitaireMove, drawCard} from './games.mjs?v=9';

const byId = id => document.getElementById(id);
const board = byId('board');
const controls = byId('controls');
const status = byId('status');
const games = {
  snake: { title:'Snake X', symbol:'●', description:'Collect energy and grow.', help:'Use arrow keys, swipe the board, or tap a direction.' },
  tiles: { title:'2048', symbol:'▦', description:'Slide and merge matching tiles.', help:'Swipe, use arrow keys or tap a direction to merge matching tiles.' },
  cards: { title:'Solitaire', symbol:'♠', description:'Build four foundations.', help:'Draw one card at a time. Select a card or stack, then select its destination. Build down in alternating colours or up by suit on the foundations.' },
  memory: { title:'Memory Match', symbol:'✦', description:'Turn over cards and find pairs.', help:'Turn over two cards at a time to find all eight pairs.' },
};
let game, state, timer, score, ended, moveDirection;
let accountRecords = null, accountUid = null, cloud;
let round;
const modeSelect = byId('mode');
const abbreviateTime = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0');
const obstacles = new Set([37,38,39,40,66,82,98,157,173,189,215,216,217,218]);
const symbols = ['☀','☾','✦','♆','◇','✹','☄','◉','♜','❖','✿','§'];
const explanations = {
  snake:'Steer with swipes, arrows, or the direction pad. Collect energy orbs to grow. Hitting a wall, obstacle, or your own body ends the run.',
  tiles:'Swipe or use the arrows to slide all tiles. Matching tiles merge once per move. Reach 2048 and keep playing until no moves remain.',
  cards:'Draw cards from the stock. Stack cards in descending order with alternating colours. Move each suit to its foundation from ace to king. Use Hint for a legal move or Undo to take back your last move.',
  memory:'Flip two cards. Matches stay visible. Find every pair. In Two players mode, pass the device after a miss. A match earns a point and another turn.',
};

const feedbackButton = byId('feedback');
let feedbackEnabled = false;
try { feedbackEnabled = localStorage.getItem('kyhub-feedback') === 'on'; } catch { /* private browsing */ }
let audio;
function applyFeedbackPreference() {
  feedbackButton.setAttribute('aria-pressed', String(feedbackEnabled));
}
function playFeedback(pitch) {
  if (!feedbackEnabled) return;
  navigator.vibrate?.(22);
  if (!audio || audio.state !== 'running') return;
  const tone = audio.createOscillator();
  const amplitude = audio.createGain();
  const now = audio.currentTime;
  tone.type = 'sine';
  tone.frequency.setValueAtTime(pitch, now);
  amplitude.gain.setValueAtTime(.07, now);
  amplitude.gain.exponentialRampToValueAtTime(.001, now+.12);
  tone.connect(amplitude).connect(audio.destination);
  tone.start(now);
  tone.stop(now+.12);
}
function unlockAudio() {
  if (!feedbackEnabled) return;
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}
feedbackButton.addEventListener('click', () => {
  feedbackEnabled = !feedbackEnabled;
  applyFeedbackPreference();
  try { localStorage.setItem('kyhub-feedback',feedbackEnabled ? 'on' : 'off'); } catch { /* storage unavailable */ }
  unlockAudio();
  playFeedback(550);
});
applyFeedbackPreference();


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
  byId('score').textContent = (game === 'memory' ? 'Turns ' : game === 'cards' ? 'Foundation cards ' : 'Score ') + score;
  const mode = round?.mode ?? 'standard';
  const best = mode === 'standard' ? accountRecords?.best?.[game] : accountRecords?.stats?.[game + '_' + mode]?.best;
  byId('best').textContent = 'Best ' + (best ?? '—');
}
function recordRound(finished) {
  if (!round?.played || round.recorded) return;
  const completed = round;
  completed.recorded = true;
  const elapsed = Math.max(0,Math.round((performance.now() - completed.startedAt) / 1000));
  const versus = game === 'memory' && completed.mode === 'versus';
  const won = game === 'memory' ? versus ? finished && state.playerScores[0] > state.playerScores[1] : state.matched.size === state.deck.length :
    game === 'cards' ? score === 52 : game === 'tiles' ? Boolean(state.reached) : Boolean(state.cleared);
  const run = { id:completed.id, game, mode:completed.mode, score:versus ? state.playerScores[0] : score,
    won, finished, at:Date.now(), elapsed };
  if (game === 'cards') run.moves = state.moves;
  if (versus) run.opponent = state.playerScores[1];
  const detail = versus ? 'Player 1 ' + run.score + ' · Player 2 ' + run.opponent
    : run.score + (game === 'memory' ? ' turns' : game === 'cards' ? ' foundation cards' : ' points');
  if (finished) {
    byId('recap').hidden = false;
    byId('recap-result').textContent = detail + ' · ' + abbreviateTime(elapsed) + (run.moves == null ? '' : ' · ' + run.moves + ' moves');
    byId('recap-save').textContent = 'Guest round. Sign in before playing to save progress.';
  }
  if (!completed.uid || completed.uid !== accountUid || !cloud) return;
  if (finished) byId('recap-save').textContent = 'Saving round…';
  cloud.saveRun(run,completed.uid).then(record => {
    if (finished && round === completed) byId('recap-save').textContent = record ? 'New personal best · Saved' : 'Saved to your arcade journal';
  }).catch(() => {
    if (finished && round === completed) byId('recap-save').textContent = 'The round could not be saved.';
    byId('account-status').textContent = 'A round could not be saved. Check your connection.';
  });
}

function finish(message) {
  ended = true;
  clearTimeout(timer);
  timer = undefined;
  status.textContent = message;
  recordRound(true);
}
function snakeFrame() {
  state.direction = state.next;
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
  const base = {relaxed:235,expert:108,standard:160,obstacles:170,timed:150}[round.mode];
  return Math.max(round.mode === 'relaxed' ? 128 : 62,base - score * 4);
}

function directional(direction) {
  if (ended) return;
  if (game === 'snake') {
    const [x,y] = directions[state.direction];
    const [dx,dy] = directions[direction];
    if (x+dx === 0 && y+dy === 0) return;
    state.next = direction;
    if (!timer) {
      status.textContent = '';
      round.played = true;
      state.lastTick = performance.now();
      timer = setTimeout(snakeFrame, snakeDelay());
      const pause = controls.querySelector('.primary');
      if (pause) pause.textContent = 'Pause';
    }
  }
  if (game === 'tiles') {
    const next = slide(state.board, direction);
    if (next.changed) {
      round.played = true;
      state.board = spawn(next.board);
      state.merged = next.points > 0;
      updateScore(score + next.points);
      render();
    }
    if (state.board.includes(2048) && !state.reached) {
      state.reached = true;
      status.textContent = 'You reached 2048!';
    }
    if (Object.keys(directions).every(key => !slide(state.board,key).changed)) finish('No moves left');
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
        render();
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
  render();
}
function undoCard() {
  if (ended || !state.history.length) return;
  Object.assign(state,state.history.pop(),{selected:null,hint:null});
  updateScore(state.foundations.reduce((sum,pile) => sum + pile.length,0),false);
  status.textContent = 'Last move undone.';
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
function selectCard(target, selectable) {
  if (ended) return;
  const previous = state.selected ? cardSnapshot() : null;
  if (previous && target.type !== 'waste' && solitaireMove(state,state.selected,target)) {
    rememberCards(previous);
    state.selected = null;
    const total = state.foundations.reduce((sum,pile) => sum + pile.length,0);
    updateScore(total);
    if (total === 52) finish('You cleared the deck!');
  } else {
    state.selected = selectable ? target : null;
  }
  render();
}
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
  parent.append(element);
}
function render() {
  board.replaceChildren();
  const milestone = byId('milestone');
  milestone.textContent = game === 'tiles' ? 'Highest tile ' + Math.max(...state.board) :
    game === 'memory' ? round.mode === 'versus' ? 'Player ' + (state.turn + 1) + ' · ' + state.playerScores.join(' : ') : 'Pairs ' + state.matched.size / 2 + ' / ' + state.deck.length / 2 :
    game === 'cards' ? 'Moves ' + state.moves + ' · Deck ' + state.stock.length :
    round.mode === 'timed' ? 'Time ' + abbreviateTime(Math.ceil(state.remaining / 1000)) :
    'Speed ' + (1 + Math.floor(Math.min(score,22) / 4));
  if (game === 'snake') {
    const area = grid(16,'snake');
    for (let i = 0; i < 256; i++) {
      const part = state.body.indexOf(i);
      const square = cell(area,'',part === 0 ? 'head' : part > 0 ? 'body' : i === state.food ? 'food' : state.walls.has(i) ? 'wall' : '');
      if (part > 0) square.style.setProperty('--trail',Math.max(.46,1 - part / state.body.length * .54));
      if (part === 0) square.dataset.direction = state.direction;
    }
  }
  if (game === 'tiles') {
    const area = grid(4,state.merged ? 'tile-grid merged' : 'tile-grid');
    state.board.forEach(value => {
      const tile = cell(area,value || '',value ? 'number' : '');
      if (value) tile.dataset.value = value;
    });
  }
  if (game === 'memory') {
    const area = grid(state.deck.length === 24 ? 6 : 4,'memory');
    state.deck.forEach((value,i) => {
      const matched = state.matched.has(i);
      const visible = matched || state.open.includes(i);
      const card = button('', () => flip(i), 'cell memory-card' + (visible ? ' revealed' : '') + (matched ? ' matched' : ''));
      const symbol = document.createElement('span');
      symbol.textContent = visible ? value : '✦';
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
function start(key, mode = 'standard') {
  if (!byId('play').hidden) recordRound(false);
  unlockAudio();
  clearInterval(timer);
  clearTimeout(timer);
  timer = undefined;
  game = key;
  round = {uid:accountUid,id:crypto.randomUUID(),mode,played:false,recorded:false,startedAt:performance.now()};
  byId('recap').hidden = true;
  modeSelect.replaceChildren(...Object.entries(modes[key]).map(([id,label]) => new Option(label,id,id === mode,id === mode)));
  byId('mode-label').hidden = modeSelect.options.length < 2;
  ended = false;
  moveDirection = ['snake','tiles'].includes(key) ? directional : null;
  board.className = 'board-' + key;
  board.classList.toggle('swipe',Boolean(moveDirection));
  byId('lobby').hidden = true;
  byId('play').hidden = false;
  byId('game-title').textContent = games[key].title;
  byId('help').textContent = explanations[key];
  status.textContent = '';
  controls.replaceChildren();
  if (moveDirection) for (const direction of ['left','up','down','right']) {
    const arrow = button({left:'←',up:'↑',down:'↓',right:'→'}[direction], () => directional(direction), 'arrow');
    arrow.setAttribute('aria-label',direction);
    controls.append(arrow);
  }
  if (key === 'snake') {
    state = {body:[136,135,134], direction:'right',next:'right',food:141,
      walls:mode === 'obstacles' ? obstacles : new Set(),remaining:60000};
    const pause = button('Start', () => {
      if (ended) return;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
        status.textContent = 'Paused';
        pause.textContent = 'Resume';
      } else {
        directional(state.next);
        pause.textContent = 'Pause';
      }
    }, 'primary');
    controls.append(pause);
  }
  if (key === 'tiles') state = {board:spawn(spawn(Array(16).fill(0)))};
  if (key === 'cards') {
    state = {...deal(),moves:0,history:[]};
    controls.append(button('Hint',hintCard),button('Undo',undoCard));
  }
  if (key === 'memory') {
    const selected = symbols.slice(0,mode === 'relaxed' ? 6 : mode === 'expert' ? 12 : 8);
    state = {deck:shuffle([...selected,...selected]),open:[],matched:new Set(),locked:false,turn:0,playerScores:[0,0]};
  }
  updateScore(0,false);
  render();
  byId('back').focus();
}
for (const [key,{title,symbol,description}] of Object.entries(games)) {
  const tile = button('', () => start(key), 'game game-' + key);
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
  if (game === 'snake' && timer && !ended) controls.querySelector('.primary')?.click();
  byId('how-to').showModal();
});
modeSelect.addEventListener('change',() => start(game,modeSelect.value));
byId('restart').addEventListener('click', () => start(game,round.mode));
byId('back').addEventListener('click', () => {
  recordRound(false);
  clearInterval(timer);
  clearTimeout(timer);
  moveDirection = null;
  byId('play').hidden = true;
  byId('lobby').hidden = false;
  byId('games').querySelector('button').focus();
});
document.addEventListener('keydown', event => {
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

import('./cloud.mjs?v=9').then(module => {
  cloud = module;
  const account = byId('account');
  account.hidden = false;
  cloud.connectAccount(account,byId('account-status'),(progress,uid) => {
    accountRecords = progress;
    accountUid = uid;
    if (game !== undefined && !byId('play').hidden) updateScore(score,false);
  });
  cloud.connectProfile();
}).catch(() => { byId('account-status').textContent = 'Online services unavailable. Guest rounds are unsaved.'; });
