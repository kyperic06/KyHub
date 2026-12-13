import {dailyDate,dayNumber,dayAt} from './kyqueens-campaign.mjs';
import {readState,writeState} from './app-kit.mjs';

export const defaults={
  highest:1,completed:{},daily:{},drafts:{},resume:null,serial:0,
  settings:{sound:true,music:false,haptics:false,autoX:false,check:false,timer:true,autoNext:false,reduced:false,theme:'pastel',crown:'classic',mark:'cross'},
  stats:{puzzles:0,playMs:0,solvedMs:0,queens:0,mistakes:0,hints:0,perfect:0,fastest:{},byDifficulty:{},timed:{}}
};
export const themes=[
  ['pastel','Pastel',0],['dark','Midnight',0],['kyos','KyOS violet',3],['vibrant','Orchard',7],['contrast','High contrast',0],['accessible','Colourblind friendly',0],
];
export const crowns=[['classic','Coronet',0],['pointed','Sunburst',3],['round','Pearl crown',8]];
export const marks=[['cross','Rounded X',0],['dot','Dot',4],['dash','Dash',10]];
export const initial=()=>structuredClone(defaults);
export function getProgress(){
  const saved=readState('kyqueens',defaults);
  return {...initial(),...saved,settings:{...defaults.settings,...saved.settings},stats:{...defaults.stats,...saved.stats}};
}
export const saveProgress=state=>writeState('kyqueens',state);

export function streaks(days,today=dailyDate()) {
  const all=Object.keys(days).map(dayNumber).sort((a,b)=>a-b);
  let longest=0,length=0,previous=-Infinity;
  for(const day of all){length=day===previous+1?length+1:1;longest=Math.max(longest,length);previous=day;}
  let cursor=dayNumber(today);
  if(!days[dayAt(cursor)])cursor--;
  let current=0;
  while(days[dayAt(cursor)]){current++;cursor--;}
  return {current,longest};
}

export const awards=[
  ['First crown','Finish a puzzle.',p=>p.stats.puzzles>=1],
  ['Clear thinker','Finish a puzzle without mistakes or hints.',p=>p.stats.perfect>=1],
  ['Royal dozen','Finish 12 puzzles.',p=>p.stats.puzzles>=12],
  ['Daily rhythm','Reach a three-day daily streak.',p=>streaks(p.daily).longest>=3],
  ['A full week','Reach a seven-day daily streak.',p=>streaks(p.daily).longest>=7],
  ['Bigger kingdom','Finish an 8×8 puzzle or larger.',p=>Object.keys(p.stats.fastest).some(n=>n>=8)],
  ['Master of realms','Finish a 12×12 puzzle.',p=>Boolean(p.stats.fastest[12])],
  ['Five flawless','Finish five puzzles without mistakes or hints.',p=>p.stats.perfect>=5],
];
export function finishPuzzle(state,session) {
  if(session.done)return false;
  session.done=true;
  const {stats}=state,n=session.board.n,time=session.elapsed;
  stats.puzzles++;stats.solvedMs+=time;
  if(!session.mistakes&&!session.hints)stats.perfect++;
  stats.fastest[n]=Math.min(stats.fastest[n]??Infinity,time);
  stats.byDifficulty[session.board.difficulty]=(stats.byDifficulty[session.board.difficulty]??0)+1;
  if(session.mode==='classic'){
    state.highest=Math.max(state.highest,session.level+1);
    const previous=state.completed[session.level]?.time;
    state.completed[session.level]={time:Math.min(previous??Infinity,time)};
  }
  if(session.mode==='daily'){
    state.daily[session.level]={time:Math.min(state.daily[session.level]?.time??Infinity,time)};
  }
  if(session.mode==='time'){
    const key=n+'×'+n+' · '+session.board.difficulty;
    stats.timed[key]=Math.min(stats.timed[key]??Infinity,time);
  }
  return true;
}
