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

test('journal preserves old bests and keeps challenge records separate', async () => {
  const { addRun } = await import('./arcade.mjs');
  const at = Date.UTC(2026,11,10);
  const base = { id:'example', game:'snake', mode:'expert', score:9, at, won:false, finished:true };
  let data = addRun({best:{snake:12}},base,'UTC');
  assert.equal(data.best.snake,12);
  assert.deepEqual(data.stats.snake_expert,{played:1,completed:1,wins:0,best:9});
  assert.equal(addRun(data,base),data);
  data = addRun(data,{...base,id:'old',at:at-31*86400000});
  assert.deepEqual(Object.keys(data.activity),['2026-12-10']);
  assert.equal(data.journal.length,2);
});
test('Memory Match tracks completed personal rounds and excludes pass-and-play from personal bests', async () => {
  const { addRun } = await import('./arcade.mjs');
  const round = {id:'one',game:'memory',mode:'standard',score:11,at:Date.now(),won:false,finished:true};
  let data = addRun({},round);
  assert.equal(data.best.memory,undefined);
  data = addRun(data,{...round,id:'two',won:true});
  data = addRun(data,{...round,id:'three',mode:'versus',score:5,won:true});
  assert.equal(data.best.memory,11);
  assert.equal(data.stats.memory_versus.best,null);
});

test('activity uses a stable account timezone and early exits do not lower win rate', async () => {
  const {addRun,activityDate} = await import('./arcade.mjs');
  const at = Date.parse('2026-12-11T14:30:00Z');
  assert.equal(activityDate(at,'Australia/Sydney'),'2026-12-12');
  const run = {id:'one',game:'cards',mode:'standard',score:0,at,finished:false,won:false};
  let result = addRun({},run,'Australia/Sydney');
  assert.equal(result.best.cards,undefined);
  assert.equal(result.stats.cards_standard.completed,0);
  result = addRun(result,{...run,id:'two',score:52,finished:true,won:true,moves:88},'UTC');
  assert.equal(result.stats.cards_standard.completed,1);
  assert.equal(result.stats.cards_standard.wins,1);
  assert.equal(result.activity['2026-12-12'].cards,2);
});

test('Solitaire replay uses the original deck and 2048 reports both moving tiles at a merge', async () => {
  const {seededRandom} = await import('./games.mjs');
  assert.deepEqual(deal(seededRandom(239)),deal(seededRandom(239)));
  assert.deepEqual(slide([0,2,0,2,...Array(12).fill(0)],'left').motions,[{from:1,to:0},{from:3,to:0}]);
});

test('daily Solitaire uses a shared seed, and the journal keeps more than twenty rounds', async () => {
  const {addRun,dailySolitaire} = await import('./arcade.mjs');
  const day = Date.parse('2026-12-11T01:00:00Z');
  assert.deepEqual(dailySolitaire(day),dailySolitaire(day + 3600000));
  assert.notEqual(dailySolitaire(day).seed,dailySolitaire(day + 86400000).seed);
  let state={};
  for (let i=0;i<24;i++) state=addRun(state,{id:String(i),game:'cards',mode:'daily',finished:true,won:true,score:52,at:day},'UTC');
  assert.equal(state.journal.length,24);
  assert.equal(state.best.cards,undefined);
});

test('Solitaire checkpoints serialize nested piles and preserve Undo history', async () => {
  const {decodeDraft,encodeDraft} = await import('./arcade.mjs');
  const initial = {...deal(),moves:0};
  const draft = {game:'cards',id:'test',state:{...initial,history:[initial]}};
  const encoded = encodeDraft(draft);
  assert.equal(encoded.state,undefined);
  assert.equal(typeof encoded.stateJson,'string');
  assert.deepEqual(decodeDraft(encoded),draft);
  assert.deepEqual(encodeDraft({game:'tiles',state:{board:[0,2]}}),{game:'tiles',state:{board:[0,2]}});
});

test('word grading limits duplicate letters to positions available',async()=>{
  const {gradeGuess,dailyWord}=await import('./puzzles.mjs');
  assert.deepEqual(gradeGuess('alley','apple'),['correct','present','absent','present','absent']);
  assert.equal(dailyWord('2026-12-12').length,5);
});
test('falling blocks use seven shapes, hold once, clear rows, and score',async()=>{
  const {newBlocks,moveBlocks}=await import('./puzzles.mjs');
  const state=newBlocks();
  assert.equal(new Set([state.piece.type,...state.queue.slice(0,6)]).size,7);
  assert.equal(moveBlocks(state,'hold'),true);
  assert.equal(moveBlocks(state,'hold'),false);
  state.board[19]=['I','I','I','','','','','I','I','I'];
  state.piece={type:'I',x:3,y:1,rotation:1};
  moveBlocks(state,'drop');
  assert.equal(state.lines,1);
  assert.ok(state.score>=100);
});
test('2048 works on compact and large boards',()=>{
  for(const size of [3,5]){
    const board=[2,2,...Array(size*size-2).fill(0)];
    const shifted=slide(board,'left');
    assert.equal(shifted.board.length,size*size);
    assert.equal(shifted.board[0],4);
  }
});

test('daily Word Orbit only improves best on a solved puzzle with fewer turns',async()=>{
  const {addRun,rotatingChallenge}=await import('./arcade.mjs');
  const at=Date.parse('2026-12-31T17:00:00Z');
  let saved=addRun({},{id:'lost',game:'words',mode:'daily',at,score:6,finished:true,won:false},'UTC');
  assert.equal(saved.stats.words_daily.best,null);
  saved=addRun(saved,{id:'won',game:'words',mode:'daily',at,score:4,finished:true,won:true},'UTC');
  saved=addRun(saved,{id:'faster',game:'words',mode:'daily',at,score:3,finished:true,won:true},'UTC');
  assert.equal(saved.stats.words_daily.best,3);
  assert.notEqual(rotatingChallenge(at).game,rotatingChallenge(at+86400000).game);
});

test('Snake queues two quick turns without accepting a reversal', async () => {
  const {queueSnakeTurn}=await import('./games.mjs');
  const turns=[];
  assert.equal(queueSnakeTurn(turns,'right','left'),false);
  assert.equal(queueSnakeTurn(turns,'right','up'),true);
  assert.equal(queueSnakeTurn(turns,'right','down'),false);
  assert.equal(queueSnakeTurn(turns,'right','left'),true);
  assert.equal(queueSnakeTurn(turns,'right','down'),false);
  assert.deepEqual(turns,['up','left']);
});

test('Orbit Blocks can move after landing before the board locks the piece', async () => {
  const {newBlocks,moveBlocks,landing,blockGrounded}=await import('./puzzles.mjs');
  const field=newBlocks();
  field.piece={type:'O',x:3,y:0,rotation:0};
  assert.equal(moveBlocks(field,'lock'),false);
  field.piece=landing(field);
  assert.equal(blockGrounded(field),true);
  assert.equal(moveBlocks(field,'down'),false);
  assert.equal(moveBlocks(field,'left'),true);
  assert.equal(field.board.flat().filter(Boolean).length,0);
  assert.equal(moveBlocks(field,'lock'),true);
  assert.deepEqual(field.board[19].slice(2,4),['O','O']);
});

test('Checkpoints detect another session and accept explicit replacement or a legacy baseline', async () => {
  const {draftRevision,canWriteDraft}=await import('./arcade.mjs');
  const legacy={id:'game',updatedAt:42};
  const first={editor:'one',baseRevision:draftRevision(legacy),rev:'a'};
  const second={editor:'two',baseRevision:draftRevision(legacy),rev:'b'};
  assert.equal(canWriteDraft(legacy,first),true);
  assert.equal(canWriteDraft(first,{...first,rev:'c'}),true);
  assert.equal(canWriteDraft(first,second),false);
  assert.equal(canWriteDraft(first,{...second,baseRevision:'a'}),true);
  assert.equal(canWriteDraft(null,{...second,baseRevision:null}),true);
  assert.equal(canWriteDraft({...first,clearId:'game',rev:'finished'},second),false);
});

test('Recap reports direction and size of a personal record difference', async () => {
  const {compareRound}=await import('./arcade.mjs');
  assert.equal(compareRound({game:'snake',score:12},9),'New personal best · 3 points more');
  assert.equal(compareRound({game:'words',score:4,won:true},3),'1 guess above your best (3)');
  assert.equal(compareRound({game:'words',score:6,won:false},3),'');
  assert.equal(compareRound({game:'memory',mode:'versus',score:9,won:true},7),'');
});
