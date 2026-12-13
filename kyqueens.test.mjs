import assert from 'node:assert/strict';
import {test} from 'node:test';
import bank from './kyqueens-bank.mjs';
import {boardSignature,connected,conflicts,solveUnique,topology,validateBoard} from './kyqueens-model.mjs';
import {classicPuzzle,countBoards,dailyPuzzle} from './kyqueens-campaign.mjs';
import {changedMark,createTapHandler} from './kyqueens-input.mjs';
import {finishPuzzle,initial,streaks} from './kyqueens-progress.mjs';
import {calculateDetail,repeatCalculation} from './calculator-model.mjs';

const first=classicPuzzle(1);
test('all shipped boards are distinct, connected, unique and logically solvable',()=>{
  assert.ok(countBoards>=2400);
  for(const [n,entries] of Object.entries(bank)){
    const distinct=new Set();
    for(const [packed,weight,rank] of entries){
      const regions=Array.from(packed,c=>parseInt(c,16));
      const proof=validateBoard(+n,regions);
      assert.ok(proof?.solved,'solve '+n+' '+packed);
      assert.equal(proof.weight,weight);
      assert.equal(proof.rank,rank);
      distinct.add(boardSignature(regions,+n));
    }
    assert.equal(distinct.size,entries.length);
  }
});

test('uniqueness search continues past the first solution',()=>{
  const regions=Array.from({length:16},(_,i)=>Math.floor(i/4));
  assert.equal(solveUnique(topology(4,regions)).length,2);
  assert.equal(validateBoard(4,regions),null);
  assert.equal(connected([0,1,1,0,2,2,3,3,0,1,1,0,2,2,3,3],4),false);
});
test('row, column, region and touching conflicts, independent of long diagonals',()=>{
  const pattern=Array.from({length:25},(_,i)=>Math.floor(i/5));
  for(const i of [1,5,6])assert.equal(conflicts(0,i,pattern,5),true);
  assert.equal(conflicts(0,12,pattern,5),false);
  const regionPair=[...pattern];regionPair[12]=0;
  assert.equal(conflicts(0,12,regionPair,5),true);
});
test('daily boards are stable and distinct across consecutive dates',()=>{
  assert.deepEqual(dailyPuzzle('2026-12-13'),dailyPuzzle('2026-12-13'));
  assert.notDeepEqual(dailyPuzzle('2026-12-13'),dailyPuzzle('2026-12-14'));
});
test('a first tap never creates a queen, taps on different squares stay separate, double is one action',()=>{
  const events=[],jobs=new Map();let id=0;
  const handler=createTapHandler({single:i=>events.push(['x',i]),double:i=>events.push(['q',i]),
    schedule:job=>{jobs.set(++id,job);return id;},cancelTimer:id=>jobs.delete(id)});
  handler.tap(0,0);
  assert.deepEqual(events,[]);
  const timeout=jobs.values().next().value;timeout();
  assert.deepEqual(events,[['x',0]]);
  handler.tap(0,400);handler.tap(1,460);handler.tap(1,550);
  assert.deepEqual(events,[['x',0],['x',0],['q',1]]);
  handler.tap(2,600);handler.cancel();
  assert.equal(jobs.size,0);
});
test('single changes X only and double replaces X or removes a crown',()=>{
  let board={queens:[],marks:[]};
  board=changedMark(board,4);assert.deepEqual(board,{queens:[],marks:[4]});
  board=changedMark(board,4);assert.deepEqual(board,{queens:[],marks:[]});
  board=changedMark(changedMark(board,4),4,true);assert.deepEqual(board,{queens:[4],marks:[]});
  assert.deepEqual(changedMark(board,4),board);
  assert.deepEqual(changedMark(board,4,true),{queens:[],marks:[]});
});
test('completion unlocks the next puzzle once and streaks use consecutive UTC dates',()=>{
  const p=initial();
  const game={board:first,mode:'classic',level:1,elapsed:9000,mistakes:0,hints:0};
  assert.equal(finishPuzzle(p,game),true);
  assert.equal(finishPuzzle(p,game),false);
  assert.equal(p.highest,2);
  assert.equal(p.stats.fastest[4],9000);
  assert.equal(p.stats.perfect,1);
  assert.deepEqual(streaks({'2026-12-09':{},'2026-12-11':{},'2026-12-12':{}},'2026-12-13'),{current:2,longest:2});
});
test('Calculator repeat equals handles multiplication and relative percentages',()=>{
  const multiply=calculateDetail('2×2');
  assert.equal(repeatCalculation(multiply.value,multiply.lastOperation),8);
  const increase=calculateDetail('100+15%');
  assert.equal(increase.value,115);
  assert.equal(repeatCalculation(150,increase.lastOperation),172.5);
});
