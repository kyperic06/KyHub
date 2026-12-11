import test from 'node:test';
import assert from 'node:assert/strict';
import { deal, slide, snakeStep, solitaireMove, spawn } from './games.mjs';

test('2048 merges each tile at most once', () => {
  const result = slide([2,2,2,2,...Array(12).fill(0)],'left');
  assert.deepEqual(result.board.slice(0,4),[4,4,0,0]);
  assert.equal(result.points,8);
  assert.equal(slide([4,4,0,0,...Array(12).fill(0)],'right').board[3],8);
  assert.equal(slide([2,0,0,0,2,...Array(11).fill(0)],'down').board[12],4);
});
test('spawn fills an empty cell and preserves occupied cells', () => {
  assert.deepEqual(spawn([2,0,4], () => 0), [2,2,4]);
  assert.deepEqual(spawn([2,4]), [2,4]);
});
test('Snake handles growth, collisions and vacated tail cells', () => {
  assert.deepEqual(snakeStep([5,4],'right',6,4),{body:[6,5,4],ate:true});
  assert.deepEqual(snakeStep([4,5],'left',9,4),{dead:true});
  assert.deepEqual(snakeStep([5,4,8,9],'down',7,4),{body:[9,5,4,8],ate:false});
  assert.deepEqual(snakeStep([5,4,8,9,10],'down',7,4),{dead:true});
});
test('Solitaire deals a complete unique deck and moves only legal cards', () => {
  const state = deal(() => 0.5);
  const cards = [...state.stock,...state.piles.flat()];
  assert.equal(new Set(cards.map(card => card.suit + card.rank)).size,52);
  assert.deepEqual(state.piles.map(pile => pile.filter(card => card.up).length),Array(7).fill(1));
  const ace = {s:0,rank:1,up:true};
  state.waste = [ace];
  assert.equal(solitaireMove(state,{type:'waste'},{type:'foundation',pile:1}),false);
  assert.equal(solitaireMove(state,{type:'waste'},{type:'foundation',pile:0}),true);
  assert.deepEqual(state.foundations[0],[ace]);
});
