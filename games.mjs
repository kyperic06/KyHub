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
  const next = Array(16).fill(0);
  let points = 0;
  for (let row = 0; row < 4; row++) {
    const ids = Array.from({length:4}, (_, i) => vertical ? i * 4 + row : row * 4 + i);
    if (reverse) ids.reverse();
    const values = ids.map(i => board[i]).filter(Boolean);
    const merged = [];
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      if (value === values[i+1]) {
        merged.push(value * 2);
        points += value * 2;
        i++;
      } else {
        merged.push(value);
      }
    }
    ids.forEach((id, i) => { next[id] = merged[i] ?? 0; });
  }
  return { board: next, points, changed: next.some((value,i) => value !== board[i]) };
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
