export const SIDES = 8;
export const TRACKS = 3;
export const WIDTH = 4.2;
export const CELL = WIDTH / TRACKS;
export const RING = WIDTH * SIDES;
export const ROW = 5;
export const APOTHEM = WIDTH / (2 * Math.tan(Math.PI / SIDES));
export const START = WIDTH / 2;
export const wrap = (value, modulus = RING) => ((value % modulus) + modulus) % modulus;
export const lateralDifference = (a,b) => wrap(a - b + RING / 2) - RING / 2;
export const names = [
  'First Contact','Starboard','Beyond the Hatch','Little Leap','Blue Shift',
  'Quartz Belt','Periapsis','Hollow Arc','Low Orbit','Violet Passage',
  'Sidewinder','Inclination','Drift Ring','Nightside','Across the Axis',
  'Helix Gate','Moon Ladder','Polar Current','Mirrored Orbit','The Turning Point',
  'Thin Air','Odd Meridian','Shadow Crossing','Starlight Thread','The Spindle',
  'Distant Relay','Gravity Weave','Blackglass','Night Transit','The Long Arc',
  'Fault Lines','Loose Quartz','Aftershocks','Rift Bloom','Falling Lattice',
  'Silent Debris','Fractured Moon','Broken Helix','Fault Shift','The Shatter Belt',
  'Eclipse Run','Tidal Lock','Knife Edge','Comet Wake','Pulsar Bridge',
  'Dark Meridian','The Last Beacon','Collapse Line','Event Horizon','Homeward Light'
];
export const chapters = ['Departure','Near Orbit','Wall Shift','Far Orbit','Fractures','Deep Space'];
export const levelChapter = n => n <= 5 ? 0 : n <= 10 ? 1 : n <= 20 ? 2 : n <= 30 ? 3 : n <= 40 ? 4 : 5;
export const LEVELS = names.length;
export const bodyColumn = u => Math.floor(wrap(u) / CELL);
export const bodyFace = u => Math.floor(wrap(u) / WIDTH);

export function random(seed) {
  let value=seed>>>0;
  return ()=> {
    value=(Math.imul(value,1664525)+1013904223)>>>0;
    return value/4294967296;
  };
}

/** Each row has one tile per angular column: 0 gap, 1 solid, 2 crumble. */
export function createTrack(level, endless = false, seed = 0) {
  const rng=random(endless?seed:0xa9eb5123 ^ Math.imul(level,64973));
  const difficulty=endless?0:Math.min(1,(level-1)/(LEVELS-1));
  const baseSpeed = 13 + 3.4*difficulty;
  const rows = [];
  const course = [];
  const jumps = [];
  const stars = new Map(), litRows = new Set();
  const section = endless?Infinity:5+Math.floor((level-1)/6);
  const turnsAllowed = endless ? Infinity : level < 21 ? 1 + Math.floor((level-11)/5) : 2 + Math.floor((level-21)/9);
  let center=START, target=START, generated=0;
  const pace = at => endless ? Math.min(1,at/460) : difficulty;
  const speed = at => endless ? 13 + 3.4 * pace(at) : baseSpeed;

  function add({opening=false,gap=false,turn=false,star=false,last=false,bridge=0,sparse=false,lit=false}={}) {
    const d=pace(generated), stage=endless?Math.floor(d*5):levelChapter(level);
    const row=Array(SIDES*TRACKS).fill(0);
    const priorCenter=center;
    if (turn) center += Math.max(-1.02,Math.min(1.02,target-center));
    const coreWidth=opening||last?2.8:stage <= 1 ? 2.17-d*.3 : 1.60-d*.55;
    for(let c=0;c<row.length;c++) {
      const cell=(c+.5)*CELL;
      const distance=Math.min(Math.abs(lateralDifference(cell,center)),turn?Math.abs(lateralDifference(cell,priorCenter)):Infinity);
      if (opening||last) {
        row[c]=1;
      } else if(distance<=coreWidth+.72) {
        if(!gap) row[c]=1;
      } else if (distance<coreWidth+1.75 && gap) {
        row[c]=0;
      } else if (!sparse && rng() > .30+d*.34) {
        row[c]=(stage>=4&&rng() < .23+d*.24)?2:1;
      }
    }
    if(stage>=4&&!gap&&!opening&&!last&&rng()<d*.52) {
      const edge=bodyColumn(center+(rng()<.5?-1:1)*(coreWidth+.42));
      if(Math.abs(lateralDifference((edge+.5)*CELL,center))>coreWidth+.75&&row[edge])row[edge]=2;
    }
    if (bridge) {
      const shoulder=center+bridge*WIDTH;
      for (let c=0;c<row.length;c++) {
        if (Math.abs(lateralDifference((c+.5)*CELL,shoulder))<=CELL*1.05) row[c]=1;
      }
    }
    if(!gap)row[bodyColumn(center)]=1;
    if(lit)litRows.add(generated);
    if(turn) {
      row[bodyColumn(priorCenter)]=1;
      row[bodyColumn(center+Math.max(-1.02,Math.min(1.02,target-center)))]=1;
    }
    if(star&&!gap)stars.set(generated,{u:wrap(center),z:(generated+.5)*ROW});
    rows.push(row);
    course.push(center);
    generated++;
  }

  const launch=endless?5:4;
  for(let i=0;i<launch;i++)add({opening:true,star:i===2,lit:i===1});
  let blocks=0, sweeps=0;
  function chunk() {
    const d=pace(generated);
    const stage=endless?Math.floor(d*6):levelChapter(level);
    blocks++;
    const canTurn=endless ? generated>20 : level>=11;
    // Change the order of challenges instead of repeating the same jump every sector.
    const pattern=(level+blocks)%4;
    const turnHere=endless?blocks%2||stage>=5:
      sweeps<turnsAllowed&&(blocks===1||pattern===2||blocks===section);
    const isBridge=(stage>=1||!endless&&level>=2)&&pattern===1;
    const bridge=isBridge?(rng()<.5?-1:1):0;
    const sparse=stage>=2&&pattern===3;
    if(!endless&&blocks===1)add({lit:true,sparse});
    if(canTurn && turnHere) {
      const sign=(rng()<.5?-1:1);
      sweeps++;
      // Large changes span several rows. Adjacent floors overlap at every corner.
      target=center+sign*(stage>=3?WIDTH*(.87+rng()*.29):WIDTH*(.76+rng()*.18));
      const turns=Math.ceil(Math.abs(target-center)/1.02);
      for(let i=0;i<turns+1;i++)add({turn:true,star:i===turns,sparse,lit:i===0});
    } else if((stage>=1||!endless&&level>=3) && (pattern===0||sparse)) {
      target=center+(rng()<.5?-1:1)*(.35+d*.72);
      for(let i=0;i<2;i++)add({turn:true});
    }
    const safe=endless?Math.round(4+(1-d)*3+rng()*2):4+(pattern===0?1:0);
    for(let i=0;i<safe;i++)add({star:i===1,bridge,sparse});
    const gapRows=stage>=3&&(pattern===0||rng()<.14+d*.52)?2:1;
    litRows.add(generated-1);
    jumps.push({start:generated*ROW,end:(generated+gapRows)*ROW});
    for(let i=0;i<gapRows;i++)add({gap:true,bridge,sparse});
    const landingRows=endless?3:2+(pattern===2?1:0);
    for(let i=0;i<landingRows;i++)add({star:i===0&&blocks%2===0,bridge,sparse,lit:i===0});
  }

  let finish=Infinity;
  if(!endless) {
    for(let i=0;i<section;i++)chunk();
    for(let i=0;i<5;i++)add({last:true,lit:i===1});
    finish=(generated-3)*ROW;
  }
  function ensure(index) {
    if(endless) {
      while(generated<=index)chunk();
    }
  }
  return {level,endless,rows,stars,course,jumps,litRows,ensure,speed,finish};
}

export function crossSection(u, height = 0) {
  const at=wrap(u), face=Math.floor(at/WIDTH), angle=face*Math.PI*2/SIDES;
  const across=at-face*WIDTH-WIDTH/2;
  const c=Math.cos(angle), s=Math.sin(angle);
  return [across*c+(APOTHEM-height)*s,across*s-(APOTHEM-height)*c];
}
