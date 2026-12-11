import {directions, shuffle, slide, spawn, snakeStep, deal, suits, solitaireMove} from './games.mjs';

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
let accountRecords = null, accountUid = null, roundUid = null, cloud;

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
  if (save && roundUid && roundUid === accountUid && accountRecords !== null) {
    const previous = accountRecords[game];
    if (previous === undefined || (game === "memory" ? score < previous : score > previous)) {
      cloud.savePersonalBest(game,score,roundUid).catch(() => {
        byId("account-status").textContent = "Cloud save failed. Check your connection and try another run.";
      });
    }
  }
  byId('score').textContent = (game === 'memory' ? 'Turns ' : game === 'cards' ? 'Foundation cards ' : 'Score ') + score;
  const best = accountRecords?.[game];
  byId('best').textContent = 'Best ' + (best ?? '—');
}
function finish(message) {
  ended = true;
  clearTimeout(timer);
  timer = undefined;
  status.textContent = message;
}
function snakeFrame() {
  state.direction = state.next;
  const next = snakeStep(state.body, state.direction, state.food, 16);
  if (next.dead) { finish('Game over'); return; }
  state.body = next.body;
  if (next.ate) {
    updateScore(score + 1);
    const free = Array.from({length:256}, (_, i) => i).filter(i => !state.body.includes(i));
    state.food = free[Math.floor(Math.random() * free.length)];
    if (!free.length) finish('You filled the board!');
  }
  render();
  if (!ended) timer = setTimeout(snakeFrame, Math.max(72,160 - score * 4));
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
      timer = setTimeout(snakeFrame, 160);
      const pause = controls.querySelector('.primary');
      if (pause) pause.textContent = 'Pause';
    }
  }
  if (game === 'tiles') {
    const next = slide(state.board, direction);
    if (next.changed) {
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
  state.open.push(index);
  if (state.open.length === 2) {
    const [first, second] = state.open;
    const matching = state.deck[first] === state.deck[second];
    updateScore(score + 1, false);
    if (matching) {
      state.matched.add(first).add(second);
      state.open = [];
      if (state.matched.size === 16) {
        updateScore(score);
        finish('You found all eight pairs!');
      }
    } else {
      state.locked = true;
      const round = state;
      timer = setTimeout(() => {
        if (state !== round) return;
        state.open = [];
        state.locked = false;
        render();
      }, 700);
    }
  }
  render();
  board.querySelectorAll('button')[index]?.focus({preventScroll:true});
}
function draw() {
  if (ended) return;
  state.selected = null;
  if (state.stock.length) {
    const card = state.stock.pop();
    card.up = true;
    state.waste.push(card);
  } else {
    state.stock = state.waste.reverse();
    state.waste = [];
  }
  render();
}
function selectCard(target, selectable) {
  if (ended) return;
  if (state.selected && target.type !== 'waste' && solitaireMove(state,state.selected,target)) {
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
  const back = !card && fallback === '◆';
  const element = button(card || back ? '' : fallback,action,
    'playing-card ' + (card ? 'face ' + (card.s % 2 ? 'red' : '') : back ? 'card-back' : 'card-slot') + (selected ? ' selected' : ''));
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
    game === 'memory' ? 'Pairs ' + state.matched.size / 2 + ' / 8' :
    game === 'cards' ? 'Deck ' + state.stock.length : 'Speed ' + (1 + Math.floor(Math.min(score,22) / 4));
  if (game === 'snake') {
    const area = grid(16,'snake');
    for (let i = 0; i < 256; i++) {
      const part = state.body.indexOf(i);
      const square = cell(area,'',part === 0 ? 'head' : part > 0 ? 'body' : i === state.food ? 'food' : '');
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
    const area = grid(4,'memory');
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
function start(key) {
  unlockAudio();
  clearInterval(timer);
  clearTimeout(timer);
  timer = undefined;
  game = key;
  roundUid = accountUid;
  ended = false;
  moveDirection = ['snake','tiles'].includes(key) ? directional : null;
  board.className = 'board-' + key;
  board.classList.toggle('swipe',Boolean(moveDirection));
  byId('lobby').hidden = true;
  byId('play').hidden = false;
  byId('game-title').textContent = games[key].title;
  byId('help').textContent = games[key].help;
  status.textContent = '';
  controls.replaceChildren();
  if (moveDirection) for (const direction of ['left','up','down','right']) {
    const arrow = button({left:'←',up:'↑',down:'↓',right:'→'}[direction], () => directional(direction), 'arrow');
    arrow.setAttribute('aria-label',direction);
    controls.append(arrow);
  }
  if (key === 'snake') {
    state = {body:[136,135,134], direction:'right',next:'right',food:141};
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
  if (key === 'cards') state = deal();
  if (key === 'memory') {
    const symbols = ['☀','☾','✦','♆','◇','✹','☄','◉'];
    state = {deck:shuffle([...symbols,...symbols]),open:[],matched:new Set(),locked:false};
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
byId('restart').addEventListener('click', () => start(game));
byId('back').addEventListener('click', () => {
  clearInterval(timer);
  clearTimeout(timer);
  moveDirection = null;
  byId('play').hidden = true;
  byId('lobby').hidden = false;
  byId('games').querySelector('button').focus();
});
document.addEventListener('keydown', event => {
  const direction = event.key.startsWith('Arrow') ? event.key.slice(5).toLowerCase() : null;
  if (!direction || !moveDirection) return;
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

import('./cloud.mjs?v=6').then(module => {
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
