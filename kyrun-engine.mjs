import {bodyColumn,bodyFace,SIDES,TRACKS,WIDTH,ROW,START,wrap,lateralDifference} from './kyrun-levels.mjs';

export const STEP=1/120;
export const SKATES=1.3;
export const physics={jump:9.35,gravity:21.7,sideSpeed:10.4,radius:.23,death:-2.5,crumble:.33};
export const startRunner = () => ({
  u:START,z:3,height:0,vu:0,vy:0,grounded:true,time:0,roll:0,crumbling:new Map(),
  collected:new Set(),stars:0,turns:0,distance:0,jumpBuffer:0,coyote:.10,
});

function tileAt(track,u,z) {
  const row=Math.max(0,Math.floor(z/ROW));
  track.ensure(row+1);
  const col=bodyColumn(u);
  return [track.rows[row]?.[col]??0,row*SIDES*TRACKS+col];
}
function contact(track,runner) {
  for(const offset of [0,-physics.radius,physics.radius]) {
    const [tile,key]=tileAt(track,runner.u+offset,runner.z);
    if(tile===1)return [tile,key];
    if(tile===2 && (runner.crumbling.get(key)??Infinity)>runner.time)return [tile,key];
  }
  return null;
}

export function advance(track,runner,controls,dt=STEP) {
  const events=[];
  const previousZ=runner.z, previousFace=bodyFace(runner.u);
  const speed=track.speed(runner.z/ROW)*(controls.skates?SKATES:1);
  const across = (Number(Boolean(controls.right))-Number(Boolean(controls.left)))*physics.sideSpeed;
  const ease=runner.grounded?13.5:8.8;
  runner.vu+=(across-runner.vu)*Math.min(1,ease*dt);
  runner.u=wrap(runner.u+runner.vu*dt);
  runner.z+=speed*dt;
  runner.distance+=speed*dt;
  runner.time+=dt;
  if (controls.jumpPressed) runner.jumpBuffer=.11;
  else runner.jumpBuffer=Math.max(0,runner.jumpBuffer-dt);
  runner.coyote=runner.grounded?.095:Math.max(0,runner.coyote-dt);
  if (runner.jumpBuffer>0&&(runner.grounded||runner.coyote>0)&&runner.height>=-.24) {
    runner.vy=physics.jump; runner.grounded=false; runner.jumpBuffer=0;runner.coyote=0;
    events.push('jump');
  }
  const nextFace=bodyFace(runner.u);
  if (nextFace!==previousFace) {
    runner.roll+=lateralDifference(nextFace*WIDTH,previousFace*WIDTH)/WIDTH;
    runner.turns++;events.push('wall');
  }
  const surface=contact(track,runner);
  if (runner.grounded && !surface) { runner.grounded=false;runner.vy=0; }
  const oldHeight=runner.height;
  if (!runner.grounded) {
    const earlyRelease=!controls.jump && runner.vy>2.1 ? 1.6 : 1;
    runner.vy-=physics.gravity*earlyRelease*dt;
    runner.height+=runner.vy*dt;
    if (runner.vy<=0 && oldHeight>=-.045 && runner.height<=0 && surface) {
      runner.height=0;runner.vy=0;runner.grounded=true;events.push('land');
    }
  }
  if(runner.grounded && surface?.[0]===2 && !runner.crumbling.has(surface[1])) {
    runner.crumbling.set(surface[1],runner.time+physics.crumble);
    events.push('crumble');
  }
  const row=Math.floor(runner.z/ROW),star=track.stars.get(row);
  if(star && !runner.collected.has(row) && Math.abs(star.z-runner.z)<.85 &&
    Math.abs(lateralDifference(star.u,runner.u))<.85 && runner.height>=-.1 && runner.height<2.3) {
    runner.collected.add(row);
    runner.stars++;events.push('star');
  }
  if (runner.height<physics.death) events.push('fall');
  else if(previousZ<track.finish && runner.z>=track.finish)events.push('finish');
  return events;
}

export function courseInput(track, runner) {
  const look=runner.z+.85;
  const index=Math.floor(look/ROW);
  track.ensure(index+5);
  const fraction=look/ROW-index;
  const current=track.course[index]??track.course.at(-1);
  const next=track.course[index+1]??current;
  const target=current+(next-current)*fraction;
  const delta=lateralDifference(target,runner.u);
  let wantsJump=false;
  if(runner.grounded) {
    const gap=track.jumps.find(jump=>jump.start>=runner.z-.03&&jump.start-runner.z<=1.12);
    wantsJump=Boolean(gap);
  }
  return {left:delta<-.10,right:delta>.10,jump:true,jumpPressed:wantsJump,skates:false};
}
