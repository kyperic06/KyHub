import {directions, shuffle, slide, spawn, snakeStep, deal, suits, solitaireMove} from './games.mjs';

const byId = id => document.getElementById(id);
const board = byId('board');
const controls = byId('controls');
const status = byId('status');
const games = {
  snake: { title:'Snake X', symbol:'⬢', description:'Collect energy and grow.', help:'Use arrow keys, swipe the board, or tap a direction.' },
  tiles: { title:'2048', symbol:'▦', description:'Slide and merge matching tiles.', help:'Swipe, use arrow keys or tap a direction to merge matching tiles.' },
  cards: { title:'Solitaire', symbol:'♠', description:'Build four foundations.', help:'Draw one card at a time. Select a card or stack, then select its destination. Build down in alternating colours or up by suit on the foundations.' },
  memory: { title:'Memory Match', symbol:'✦', description:'Turn over cards and find pairs.', help:'Turn over two cards at a time to find all eight pairs.' },
};
let game, state, timer, score, ended, moveDirection;
let records, accountRecords = null, cloud;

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

try { records = JSON.parse(localStorage.getItem('kyhub-bests')) ?? {}; } catch { records = {}; }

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
  if (save && accountRecords !== null) {
    const previous = accountRecords[game];
    if (previous === undefined || (game === "memory" ? score < previous : score > previous)) {
      cloud.savePersonalBest(game,score).catch(() => {
        byId("account-status").textContent = "Cloud save failed. Your device best is still available.";
      });
    }
  }
  if (save && (records[game] === undefined || (game === 'memory' ? score < records[game] : score > records[game]))) {
    records[game] = score;
    try { localStorage.setItem('kyhub-bests', JSON.stringify(records)); } catch { /* storage unavailable */ }
  }
  byId('score').textContent = (game === 'memory' ? 'Turns ' : 'Score ') + score;
  const best = accountRecords?.[game] ?? records[game];
  byId('best').textContent = 'Best ' + (best ?? '—');
}
function finish(message) {
  ended = true;
  clearInterval(timer);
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
}
function directional(direction) {
  if (ended) return;
  if (game === 'snake') {
    const [x,y] = directions[state.direction];
    const [dx,dy] = directions[direction];
    if (x+dx === 0 && y+dy === 0) return;
    state.next = direction;
    if (!timer) timer = setInterval(snakeFrame, 145);
  }
  if (game === 'tiles') {
    const next = slide(state.board, direction);
    if (next.changed) {
      state.board = spawn(next.board);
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
const cardName = card => (['A','2','3','4','5','6','7','8','9','10','J','Q','K'][card.rank-1]) + card.suit;
function addCard(parent, card, target, fallback, action) {
  const selected = state.selected && Object.keys(target).every(key => state.selected[key] === target[key]);
  parent.append(button(card ? cardName(card) : fallback, action,
    (card ? 'face ' + (card.s % 2 ? 'red' : '') : '') + (selected ? ' selected' : '')));
}
function render() {
  board.replaceChildren();
  if (game === 'snake') {
    const area = grid(16,'snake');
    for (let i = 0; i < 256; i++) cell(area,'',i === state.body[0] ? 'head' : state.body.includes(i) ? 'body' : i === state.food ? 'food' : '');
  }
  if (game === 'tiles') {
    const area = grid(4);
    state.board.forEach(value => {
      const tile = cell(area,value || '',value ? 'number' : '');
      if (value) tile.style.setProperty('--shade',(275 + Math.log2(value)*13)%360);
    });
  }
  if (game === 'memory') {
    const area = grid(4,'memory');
    state.deck.forEach((value,i) => {
      const matched = state.matched.has(i);
      const visible = matched || state.open.includes(i);
      const card = button(visible ? value : '✧', () => flip(i), 'cell' + (matched ? ' matched' : ''));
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
    const lower = grid(7,'cards');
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
  ended = false;
  moveDirection = ['snake','tiles'].includes(key) ? directional : null;
  board.classList.toggle('swipe',Boolean(moveDirection));
  byId('lobby').hidden = true;
  byId('play').hidden = false;
  byId('game-title').textContent = games[key].title;
  byId('help').textContent = games[key].help;
  status.textContent = '';
  controls.replaceChildren();
  if (moveDirection) for (const direction of ['left','up','down','right']) {
    controls.append(button(direction, () => directional(direction)));
  }
  if (key === 'snake') {
    state = {body:[136,135,134], direction:'right',next:'right',food:141};
    controls.append(button('Start', () => directional(state.next)));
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
  const tile = button('', () => start(key), 'game');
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

import('./cloud.mjs').then(module => {
  cloud = module;
  const account = byId('account');
  const rankingGame = byId('ranking-game');
  const rankingList = byId('ranking-list');
  const rankingStatus = byId('ranking-status');
  account.hidden = false;
  byId('rankings').hidden = false;
  cloud.connectAccount(account,byId('account-status'),progress => {
    accountRecords = progress;
    if (game !== undefined && !byId('play').hidden) updateScore(score,false);
  });
  for (const [key,info] of Object.entries(games)) {
    rankingGame.add(new Option(info.title,key));
  }
  let stop = () => {};
  function rank() {
    stop();
    rankingList.replaceChildren();
    rankingStatus.textContent = 'Connecting…';
    stop = cloud.watchLeaderboard(rankingGame.value,(rows,fromCache) => {
      rankingList.replaceChildren(...rows.map(row => {
        const item = document.createElement('li');
        item.textContent = (row.displayName ?? 'Player') + ' · ' + row.score;
        return item;
      }));
      rankingStatus.textContent = fromCache ? 'Offline' : rows.length ? '' : 'No verified scores yet.';
    }, () => { rankingStatus.textContent = 'Leaderboard unavailable'; });
  }
  rankingGame.addEventListener('change',rank);
  rank();
}).catch(() => {});
