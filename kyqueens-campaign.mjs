import bank from './kyqueens-bank.mjs';
import {boardSignature,canonical,hash,random,transform,validateBoard,sizes,difficulties} from './kyqueens-model.mjs';

const cutoffs=[7,15,22,30,43,60,78,100,125];
const categorySize=n=>n===4?0:n<=6?1:n<=8?2:n<=10?3:4;
export function rating(n,weight,rank){
  const baseline=categorySize(n);
  const bonus=(rank>=4||weight>=7)?2:(rank>=3||weight>=3)?1:0;
  return difficulties[Math.min(4,baseline+bonus)];
}

function info(entry,n,variation=0){
  const regions=transform([...entry[0]].map(c=>parseInt(c,16)),n,variation);
  const result=validateBoard(n,regions);
  if(!result)throw Error('The puzzle failed its integrity check.');
  return {n,regions,solution:result.solution,weight:entry[1],rank:entry[2],difficulty:rating(n,entry[1],entry[2])};
}

const ordered=[];
for(const [index,n] of sizes.entries())for(const entry of bank[n].slice(0,cutoffs[index]))ordered.push([n,entry]);
const left=sizes.flatMap((n,i)=>bank[n].slice(cutoffs[i]).map(entry=>[n,entry]));
left.sort((a,b)=>(a[0]*4+a[1][1]*3+a[1][2])-(b[0]*4+b[1][1]*3+b[1][2]));
ordered.push(...left);
export const countBoards=ordered.length;

export function classicPuzzle(level) {
  const position=Math.max(0,level-1), [n,entry]=ordered[position%ordered.length];
  const variation=Math.floor(position/ordered.length)%8;
  return info(entry,n,variation);
}
export const UTC_DAY=86400000;
export const dailyDate=(now=Date.now())=>new Date(now).toISOString().slice(0,10);
export const dayNumber=day=>Math.floor(Date.parse(day+'T00:00:00Z')/UTC_DAY);
export const dayAt=number=>new Date(number*UTC_DAY).toISOString().slice(0,10);
const epoch=dayNumber('2026-01-01');
const dailyBoards=left.filter(([n,entry])=>n>=5&&n<=10&&entry[1]<=7);
const dailyIndices=dailyBoards.map((_,i)=>i);
const seeded=random(hash('kyqueens daily path v1'));
for(let i=dailyIndices.length-1;i>0;i--){const j=Math.floor(seeded()*(i+1));[dailyIndices[i],dailyIndices[j]]=[dailyIndices[j],dailyIndices[i]];}
export function dailyPuzzle(day) {
  const index=dayNumber(day)-epoch;
  const [n,entry]=dailyBoards[dailyIndices[((index%dailyIndices.length)+dailyIndices.length)%dailyIndices.length]];
  return info(entry,n,hash(day)%8);
}

export function targetRange(level){
  return [[0,0],[0,2],[1,4],[2,7],[3,Infinity]][level];
}
export function backupPuzzle(n,level,seed) {
  const values=bank[n], [lo,hi]=targetRange(level);
  const exact=values.filter(entry=>entry[1]>=lo&&entry[1]<=hi);
  const within=exact.length?exact:values.slice(-Math.max(4,Math.ceil(values.length*.18)));
  return info(within[hash(seed)%within.length],n,hash(seed+' orientation')%8);
}
