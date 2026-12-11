export const directions = { up: [0,-1], down: [0,1], left: [-1,0], right: [1,0] };
export function shuffle(values, random = Math.random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function slide(board, direction) {
  const vertical = direction === 'up' || direction === 'down';
  const reverse = direction === 'right' || direction === 'down';
  const size = Math.sqrt(board.length);
  const next = Array(board.length).fill(0);
  let points = 0;
  const motions = [];
  for (let row = 0; row < size; row++) {
    const ids = Array.from({length:size}, (_, i) => vertical ? i * size + row : row * size + i);
    if (reverse) ids.reverse();
    const values = ids.filter(i => board[i]);
    const merged = [];
    for (let i = 0; i < values.length; i++) {
      const from = values[i], to = ids[merged.length];
      const value = board[from];
      motions.push({from,to});
      if (value === board[values[i+1]]) {
        motions.push({from:values[i+1],to});
        merged.push(value * 2);
        points += value * 2;
        i++;
      } else {
        merged.push(value);
      }
    }
    ids.forEach((id, i) => { next[id] = merged[i] ?? 0; });
  }
  return { board: next, points, motions, changed: next.some((value,i) => value !== board[i]) };
}
export function spawn(board, random = Math.random) {
  const empty = board.flatMap((value, index) => value === 0 ? [index] : []);
  if (empty.length) board[empty[Math.floor(random() * empty.length)]] = random() < .9 ? 2 : 4;
  return board;
}
export function snakeStep(body, direction, food, size) {
  const [dx,dy] = directions[direction];
  const x = body[0] % size + dx;
  const y = Math.floor(body[0] / size) + dy;
  const head = y * size + x;
  const ate = head === food;
  if (x < 0 || x >= size || y < 0 || y >= size ||
      (ate ? body : body.slice(0,-1)).includes(head)) return { dead: true };
  return { body: [head, ...(ate ? body : body.slice(0,-1))], ate };
}
export const suits = ['♠','♥','♣','♦'];
export function deal(random = Math.random) {
  const stock = shuffle(suits.flatMap((suit, s) => Array.from({length:13}, (_, i) =>
    ({ suit, s, rank: i+1, up: false }))), random);
  const piles = Array.from({length:7}, (_, i) => stock.splice(0,i+1));
  for (const pile of piles) pile.at(-1).up = true;
  return { stock, piles, waste: [], foundations: suits.map(() => []) };
}
export function solitaireMove(state, from, to) {
  if (from.type === to.type && from.pile === to.pile) return false;
  const source = from.type === 'waste' ? state.waste : state.piles[from.pile];
  const index = from.type === 'waste' ? source.length-1 : from.index;
  const card = source[index];
  if (!card?.up) return false;
  const foundation = to.type === 'foundation';
  const target = foundation ? state.foundations[to.pile] : state.piles[to.pile];
  const top = target.at(-1);
  const valid = foundation
    ? index === source.length-1 && card.s === to.pile && card.rank === target.length+1
    : top ? top.up && top.s % 2 !== card.s % 2 && top.rank === card.rank+1 : card.rank === 13;
  if (!valid) return false;
  target.push(...source.splice(index));
  if (from.type === 'pile' && source.length) source.at(-1).up = true;
  return true;
}

export const memorySymbols = ['☀','☾','✦','♆','◇','✹','☄','◉'];

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525,state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function snakeFood(body, random) {
  const free = Array.from({length:256}, (_, i) => i).filter(i => !body.includes(i));
  return free[Math.floor(random() * free.length)];
}

export function drawCard(state) {
  if (state.stock.length) {
    const card = state.stock.pop();
    card.up = true;
    state.waste.push(card);
  } else {
    state.stock = state.waste.reverse();
    state.waste = [];
  }
}

export function verifyReplay(game, seed, actions) {
  if (!Array.isArray(actions) || !actions.length || actions.length > 20000) throw Error('Invalid replay length');
  const random = seededRandom(seed);
  let score = 0;
  if (game === 'tiles') {
    let board = spawn(spawn(Array(16).fill(0),random),random);
    for (const direction of actions) {
      if (!Object.hasOwn(directions,direction)) throw Error('Invalid 2048 move');
      const next = slide(board,direction);
      if (!next.changed) throw Error('Unchanged 2048 move');
      board = spawn(next.board,random);
      score += next.points;
    }
    return score;
  }
  if (game === 'snake') {
    let body = [136,135,134], food = 141, previous = 'right';
    for (const direction of actions) {
      if (!Object.hasOwn(directions,direction)) throw Error('Invalid Snake direction');
      const [x,y] = directions[previous];
      const [dx,dy] = directions[direction];
      if (x+dx === 0 && y+dy === 0) throw Error('Invalid Snake reversal');
      const next = snakeStep(body,direction,food,16);
      if (next.dead) throw Error('Snake collision');
      body = next.body;
      previous = direction;
      if (next.ate) {
        score++;
        food = snakeFood(body,random);
      }
    }
    return score;
  }
  if (game === 'memory') {
    const deck = shuffle([...memorySymbols,...memorySymbols],random);
    const matched = new Set();
    if (actions.length % 2) throw Error('Incomplete turn');
    for (let i = 0; i < actions.length; i += 2) {
      const [a,b] = [actions[i],actions[i+1]];
      if (matched.size === 16 || [a,b].some(index => !Number.isInteger(index) || index < 0 || index > 15 || matched.has(index)) || a === b) {
        throw Error('Invalid Memory Match turn');
      }
      if (deck[a] === deck[b]) matched.add(a).add(b);
      score++;
    }
    if (matched.size !== 16) throw Error('Incomplete Memory Match replay');
    return score;
  }
  if (game === 'cards') {
    const state = deal(random);
    const pile = card => Number.isInteger(card?.pile) && card.pile >= 0 && card.pile < (card.type === 'foundation' ? 4 : 7);
    for (const action of actions) {
      if (action === 'draw') { drawCard(state); continue; }
      const {from,to} = action ?? {};
      const validFrom = from?.type === 'waste' ||
        (from?.type === 'pile' && pile(from) && Number.isInteger(from.index) && from.index >= 0);
      const validTo = ['pile','foundation'].includes(to?.type) && pile(to);
      if (!validFrom || !validTo || !solitaireMove(state,from,to)) throw Error('Invalid Solitaire move');
    }
    return state.foundations.reduce((sum,pile) => sum + pile.length,0);
  }
  throw Error('Unknown game');
}

export function queueSnakeTurn(turns, current, next) {
  if (turns.length >= 2) return false;
  const previous = turns.at(-1) ?? current;
  const [x,y] = directions[previous], [dx,dy] = directions[next];
  if (previous === next || (x + dx === 0 && y + dy === 0)) return false;
  turns.push(next);
  return true;
}
