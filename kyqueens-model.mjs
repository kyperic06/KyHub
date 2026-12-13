export const sizes = [4,5,6,7,8,9,10,11,12];
export const difficulties = ['Beginner','Easy','Medium','Hard','Expert'];
export const WIN_MS = 325;
export const rowOf = (i,n) => Math.floor(i/n);
export const colOf = (i,n) => i%n;

export function conflicts(a,b,regions,n) {
  if (a===b) return false;
  const dr=Math.abs(rowOf(a,n)-rowOf(b,n)), dc=Math.abs(colOf(a,n)-colOf(b,n));
  return dr===0||dc===0||regions[a]===regions[b]||(dr===1&&dc===1);
}

export function topology(n, regions) {
  const units=Array.from({length:n*3},()=>[]);
  const memberships=regions.map((r,i)=>{
    const keys=[rowOf(i,n),n+colOf(i,n),2*n+r];
    for(const key of keys)units[key].push(i);
    return keys;
  });
  const peers=regions.map((_,a)=>Uint8Array.from(regions,(_,b)=>Number(conflicts(a,b,regions,n))));
  return {n,regions,units,memberships,peers};
}

export function unitName(key,n) {
  if(key<n)return 'row '+(key+1);
  if(key<n*2)return 'column '+(key-n+1);
  return 'region '+(key-2*n+1);
}

function neighbour(i,n,direction) {
  if(direction===0)return i>=n?i-n:-1;
  if(direction===1)return i+n<n*n?i+n:-1;
  if(direction===2)return i%n?i-1:-1;
  return i%n<n-1?i+1:-1;
}

export function connected(regions,n) {
  if(regions.length!==n*n||regions.some(r=>!Number.isInteger(r)||r<0||r>=n))return false;
  const seen=new Uint8Array(n*n),components=new Set();
  for(let i=0;i<regions.length;i++) {
    if(seen[i])continue;
    if(components.has(regions[i]))return false;
    components.add(regions[i]);
    const queue=[i];seen[i]=1;
    for(let j=0;j<queue.length;j++)for(let d=0;d<4;d++){
      const adj=neighbour(queue[j],n,d);
      if(adj>=0&&!seen[adj]&&regions[adj]===regions[i]){seen[adj]=1;queue.push(adj);}
    }
  }
  return components.size===n;
}

export function solveUnique(t,limit=2) {
  const {n,units,memberships,peers,regions}=t;
  const used=new Uint8Array(n*3),blocked=new Uint8Array(regions.length);
  const chosen=[],solutions=[];
  function visit(){
    if(chosen.length===n){solutions.push([...chosen]);return solutions.length>=limit;}
    let best=null;
    for(let k=0;k<units.length;k++){
      if(used[k])continue;
      const free=units[k].filter(i=>!blocked[i]);
      if(!free.length)return false;
      if(!best||free.length<best.length)best=free;
      if(best.length===1)break;
    }
    for(const cell of best){
      chosen.push(cell);
      for(const key of memberships[cell])used[key]=1;
      for(let i=0;i<blocked.length;i++)blocked[i]+=peers[cell][i];
      if(visit())return true;
      for(let i=0;i<blocked.length;i++)blocked[i]-=peers[cell][i];
      for(const key of memberships[cell])used[key]=0;
      chosen.pop();
    }
    return false;
  }
  visit();
  return solutions;
}

export function logicalState(t,queens=[]) {
  const {n,regions,memberships,peers}=t;
  const used=new Uint8Array(n*3);
  const active=new Uint8Array(regions.length).fill(1);
  for(const q of queens) {
    active[q]=0;
    for(const key of memberships[q])used[key]=1;
    for(let i=0;i<active.length;i++)if(peers[q][i])active[i]=0;
  }
  return {active,used};
}

export function deduction(t,state) {
  const {n,units,memberships,peers}=t,{active,used}=state;
  const choices=units.map((cells,key)=>used[key]?null:cells.filter(i=>active[i]));
  for(const [key,cells] of choices.entries()){
    if(cells?.length===0)return {type:'contradiction',key};
    if(cells?.length===1)return {type:'place',key,cells,focus:cells,rank:1};
  }
  // Every location in one unit rules out the target, regardless of which is eventually used.
  for(const [key,focus] of choices.entries()){
    if(!focus||focus.length>n)continue;
    const targets=peers[focus[0]];
    const cells=[];
    for(let i=0;i<active.length;i++)if(active[i]&&targets[i]&&focus.every(q=>peers[q][i]))cells.push(i);
    if(cells.length)return {type:'ruleout',key,cells,focus,rank:2};
  }
  // Hall subsets: two or three units reserve exactly that many slots on another axis.
  for(let axis=0;axis<3;axis++)for(let to=0;to<3;to++){
    if(axis===to)continue;
    const candidates=[];
    for(let i=0;i<n;i++){
      const key=axis*n+i,options=choices[key];
      if(!options)continue;
      const mask=options.reduce((acc,cell)=>acc|1<<(memberships[cell][to]%n),0);
      if(popcount(mask)<=3)candidates.push({i,key,mask,options});
    }
    function evaluate(group,mask){
      if(popcount(mask)!==group.length)return null;
      const keys=group.map(unit=>unit.key);
      const cells=[];
      for(let i=0;i<active.length;i++)if(active[i]&&(mask&(1<<(memberships[i][to]%n)))&&!keys.includes(memberships[i][axis]))cells.push(i);
      if(cells.length)return {type:'subset',key:keys[0],keys,cells,focus:group.flatMap(x=>x.options),rank:group.length+1,to,mask};
      return null;
    }
    for(let a=0;a<candidates.length;a++)for(let b=a+1;b<candidates.length;b++){
      const one=candidates[a],two=candidates[b],pair=one.mask|two.mask;
      const found=evaluate([one,two],pair);
      if(found)return found;
      if(popcount(pair)>3)continue;
      for(let c=b+1;c<candidates.length;c++) {
        const three=candidates[c],result=evaluate([one,two,three],pair|three.mask);
        if(result)return result;
      }
    }
  }
  return null;
}
function popcount(x){let count=0;while(x){x&=x-1;count++;}return count;}

export function solveLogic(t,queens=[]) {
  const state=logicalState(t,queens),placed=[...queens],steps=[];
  for(let i=0;i<t.regions.length+t.n&&placed.length<t.n;i++){
    const step=deduction(t,state);
    if(!step||step.type==='contradiction')break;
    steps.push(step);
    if(step.type==='place'){
      const [cell]=step.cells;placed.push(cell);state.active[cell]=0;
      for(const key of t.memberships[cell])state.used[key]=1;
      for(let j=0;j<state.active.length;j++)if(t.peers[cell][j])state.active[j]=0;
    }else for(const cell of step.cells)state.active[cell]=0;
  }
  const rank=Math.max(0,...steps.map(s=>s.rank));
  const weight=steps.reduce((a,s)=>a+(s.rank===1?0:s.rank===2?1:s.rank*2),0);
  return {solved:placed.length===t.n,placed,steps,rank,weight};
}

export function validateBoard(n,regions) {
  if(!connected(regions,n))return null;
  const t=topology(n,regions),logic=solveLogic(t);
  if(!logic.solved)return null;
  const found=solveUnique(t,2);
  if(found.length!==1)return null;
  if(found[0].some(i=>!logic.placed.includes(i)))return null;
  return {...logic,solution:found[0].sort((a,b)=>a-b)};
}

export function hash(value) {
  let x=2166136261;
  for(const ch of String(value))x=Math.imul(x^ch.charCodeAt(0),16777619);
  return x>>>0;
}
export function random(seed) {
  let a=seed>>>0;
  return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}
export function permute(values,rng) {
  for(let i=values.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[values[i],values[j]]=[values[j],values[i]];}
  return values;
}
export function candidateBoard(n,rng,clues=0) {
  let cols;
  do{cols=permute(Array.from({length:n},(_,i)=>i),rng);}while(cols.some((c,i)=>i&&Math.abs(c-cols[i-1])===1));
  const cells=Array(n*n).fill(-1),frontiers=Array.from({length:n},()=>[]);
  const seeds=permute(Array.from({length:n},(_,i)=>i),rng);
  const frozen=new Set(seeds.slice(0,clues));
  const weights=Array.from({length:n},()=>.25+rng()*2.4);
  const spread=(cell,region)=>{
    for(let d=0;d<4;d++){const adj=neighbour(cell,n,d);if(adj>=0&&cells[adj]===-1)frontiers[region].push(adj);}
  };
  for(let i=0;i<n;i++)cells[i*n+cols[i]]=i;
  for(let i=0;i<n;i++)spread(i*n+cols[i],i);
  for(let k=n;k<n*n;k++){
    let r=-1;
    for(const allowFrozen of [false,true]){
      let total=0;
      for(let i=0;i<n;i++){
        if(!allowFrozen&&frozen.has(i))continue;
        const f=frontiers[i];while(f.length&&cells[f.at(-1)]!==-1)f.pop();
        if(!f.length)continue;
        total+=weights[i];
        if(rng()*total<weights[i])r=i;
      }
      if(r>=0)break;
    }
    const f=frontiers[r],cell=f.pop();
    cells[cell]=r;spread(cell,r);
  }
  return cells;
}
export function canonical(regions) {
  const seen=new Map();
  return regions.map(r=>{if(!seen.has(r))seen.set(r,seen.size);return seen.get(r).toString(16);}).join('');
}
export function transform(regions,n,variant) {
  return regions.map((_,i)=>{
    let r=rowOf(i,n),c=colOf(i,n);
    if(variant&4)c=n-1-c;
    for(let k=0;k<(variant&3);k++)[r,c]=[c,n-1-r];
    return regions[r*n+c];
  });
}
export function boardSignature(regions,n) {
  return Array.from({length:8},(_,i)=>canonical(transform(regions,n,i))).sort()[0];
}
export function generateValidated(n,rng,{minWeight=0,maxWeight=Infinity,attempts=10000}={}) {
  for(let i=0;i<attempts;i++){
    const clues=Math.min(n-2,Math.max(0,Math.round(n*(minWeight>=2?.37:.60)+(rng()-.53)*5)));
    const regions=candidateBoard(n,rng,clues),result=validateBoard(n,regions);
    if(result&&result.weight>=minWeight&&result.weight<=maxWeight)return {n,regions,...result};
  }
  return null;
}
