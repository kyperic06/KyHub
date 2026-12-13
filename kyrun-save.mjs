import {LEVELS} from './kyrun-levels.mjs';
import {readState,writeState} from './app-kit.mjs';

export const defaults = {
  highest:1,current:1,completed:{},selected:'grey',stars:0,starKeys:{},achievements:[],endlessBest:0,endlessScore:0,
  attempts:0,distance:0,seconds:0,turns:0,settings:{
    master:65,music:26,effects:85,mute:false,graphics:'balanced',reduced:false,skates:false,fullscreen:false
  }
};
export const milestones=[
  ['first','First Contact','Finish your first level.',p=>Object.keys(p.completed).length>=1],
  ['bank','New Perspective','Make 10 wall transitions.',p=>p.turns>=10],
  ['orbit','Into Orbit','Finish 10 levels.',p=>Object.keys(p.completed).length>=10],
  ['half','Halfway Home','Finish 25 levels.',p=>Object.keys(p.completed).length>=25],
  ['all','Homeward Light','Finish all 50 levels.',p=>Object.keys(p.completed).length>=LEVELS],
  ['stars','Star Collector','Earn 100 stars.',p=>p.stars>=100],
  ['distance','Deep Space','Run 5,000 metres across all modes.',p=>p.distance>=5000],
  ['endless','Long Haul','Run 1,000 metres in one Endless attempt.',p=>p.endlessBest>=1000],
  ['grit','Keep Going','Start 30 attempts.',p=>p.attempts>=30],
];
export function freshProgress() {return structuredClone(defaults);}
export function loadProgress() {
  const saved=readState('kyrun',defaults);
  return {...freshProgress(),...saved,settings:{...defaults.settings,...saved.settings}};
}
export function saveProgress(progress) {return writeState('kyrun',progress);}
export function awardMilestones(progress) {
  const earned=[];
  for(const [key,title,,check] of milestones) {
    if(!progress.achievements.includes(key)&&check(progress)) {
      progress.achievements.push(key);earned.push(title);
    }
  }
  return earned;
}
export function finishLevel(progress,level,seconds,stars) {
  const old=progress.completed[level];
  progress.completed[level]={time:Math.min(old?.time??Infinity,seconds),stars:Math.max(old?.stars??0,stars)};
  if(!old)progress.stars+=5;
  progress.highest=Math.min(LEVELS,Math.max(progress.highest,level+1));
  progress.current=Math.min(LEVELS,level+1);
  return !old;
}
export function recordStar(progress,track,row) {
  const key=track.level+':'+row;
  if(!track.endless&&progress.starKeys[key])return false;
  if(!track.endless)progress.starKeys[key]=true;
  progress.stars++;
  return true;
}
