import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advance,courseInput,startRunner,STEP,physics,SKATES} from './kyrun-engine.mjs';
import {LEVELS,ROW,WIDTH,START,bodyFace,createTrack,levelChapter} from './kyrun-levels.mjs';
import {runners} from './kyrun-render.mjs';
import {awardMilestones,finishLevel,freshProgress,loadProgress,recordStar,saveProgress} from './kyrun-save.mjs';

function run(track,maxSteps=24000) {
  const runner=startRunner();
  const seen=new Set();
  for(let step=0;step<maxSteps;step++) {
    for(const event of advance(track,runner,courseInput(track,runner))) {
      seen.add(event);
      assert.notEqual(event,'fall','sanctioned route fell at '+runner.z.toFixed(2)+' in '+track.level);
    }
    if(seen.has('finish'))break;
  }
  return {runner,seen};
}

test('all 50 distinct campaign tunnels can be completed in the original physics engine without skates',()=>{
  assert.equal(LEVELS,50);
  const signatures=new Set();
  let previousSpeed=0,previousFinish=0;
  for(let level=1;level<=LEVELS;level++) {
    const track=createTrack(level);
    assert.ok(track.speed(0)>=previousSpeed);
    if(previousFinish)assert.ok(track.finish/previousFinish>.80&&track.finish/previousFinish<1.45);
    previousSpeed=track.speed(0);previousFinish=track.finish;
    const signature=track.rows.map(row=>row.join('')).join('');
    assert.equal(signatures.has(signature),false);
    signatures.add(signature);
    const {runner,seen}=run(track);
    assert.equal(seen.has('finish'),true,'failed to reach exit for level '+level);
    assert.equal(seen.has('jump'),true);
    if(level>=11)assert.ok(runner.turns>0);
    if(level<31)assert.equal(track.rows.some(row=>row.includes(2)),false);
    else assert.ok(track.rows.some(row=>row.includes(2)));
  }
});

test('endless maintains a navigable path as difficulty rises for 64 new seeds',()=>{
  for(let seed=0;seed<64;seed++) {
    const track=createTrack(1,true,seed);
    const {runner,seen}=run(track,26000);
    assert.ok(runner.distance>3000);
    assert.equal(seen.has('finish'),false);
    assert.ok(track.speed(500)>track.speed(0));
  }
});
test('a sustained input traverses every surface and rotates a full turn',()=>{
  const track={rows:Array.from({length:50},()=>Array(24).fill(1)),ensure:()=>{},stars:new Map(),speed:()=>13,finish:Infinity};
  const runner=startRunner(),faces=new Set();
  for(let i=0;i<500;i++) {
    advance(track,runner,{right:true});
    faces.add(bodyFace(runner.u));
  }
  assert.equal(faces.size,8);
  assert.ok(runner.roll>=8);
  assert.equal(runner.grounded,true);
});
test('launch, simultaneous jump and steering, landing, crumble, then gravity through a hole',()=>{
  const track={rows:Array.from({length:50},()=>Array(24).fill(1)),ensure:()=>{},stars:new Map(),speed:()=>13,finish:Infinity};
  const rider=startRunner();
  assert.ok(advance(track,rider,{jumpPressed:true,jump:true,right:true}).includes('jump'));
  assert.ok(rider.height>0);
  assert.ok(rider.u>START);
  for(let i=0;i<150;i++)advance(track,rider,{jump:true});
  assert.equal(rider.grounded,true);
  const crumble={...track,rows:Array.from({length:50},()=>Array(24).fill(2)),speed:()=>1};
  const crumbling=startRunner();
  assert.ok(advance(crumble,crumbling,{}).includes('crumble'));
  for(let i=0;i<180;i++) advance(crumble,crumbling,{});
  assert.ok(crumbling.height<physics.death);
  const hole={...track,rows:Array.from({length:50},()=>Array(24).fill(0))};
  const falling=startRunner();
  assert.ok(Array.from({length:100},()=>advance(hole,falling,{})).flat().includes('fall'));
  assert.equal(startRunner().z,3);
});
test('skates increase forward speed 30 percent without affecting height, gravity or side movement',()=>{
  assert.equal(SKATES,1.3);
  const t=createTrack(1), normal=startRunner(), skater=startRunner();
  for(let i=0;i<58;i++) {
    const c={jumpPressed:i===0,jump:true,right:true};
    advance(t,normal,c,STEP);advance(t,skater,{...c,skates:true},STEP);
  }
  assert.ok(Math.abs(skater.distance/normal.distance-1.3)<1e-10);
  assert.equal(skater.height,normal.height);
  assert.equal(skater.u,normal.u);
  assert.equal(runners.length,5);
  assert.equal(runners[0].unlock,0);
  for(const c of runners)assert.deepEqual(Object.keys(c).sort(),['body','id','name','shade','shine','unlock']);
});
test('campaign completion, replay and settings persist without resetting rewards',()=>{
  const cache=new Map();
  globalThis.localStorage={getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)};
  globalThis.window={dispatchEvent:()=>{}};
  const state=freshProgress();
  assert.equal(finishLevel(state,1,29,5),true);
  assert.equal(finishLevel(state,1,27,2),false);
  assert.equal(state.stars,5);
  assert.equal(state.highest,2);
  assert.equal(state.completed[1].time,27);
  const track=createTrack(1);
  assert.equal(recordStar(state,track,3,1),true);
  assert.equal(recordStar(state,track,3,2),false);
  assert.deepEqual(awardMilestones(state),['First Contact']);
  state.settings.skates=true;
  state.settings.master=20;
  state.selected='blue';
  assert.equal(saveProgress(state),true);
  assert.deepEqual(loadProgress(),state);
});
