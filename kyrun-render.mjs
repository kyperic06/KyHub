import {APOTHEM,CELL,ROW,SIDES,TRACKS,WIDTH,bodyFace,crossSection,random} from './kyrun-levels.mjs';

export const runners=[
  {id:'grey',name:'Grey',body:'#d2cadf',shine:'#f2edf7',shade:'#9186a9',unlock:0},
  {id:'pink',name:'Pink',body:'#f58fc7',shine:'#ffcee7',shade:'#b95198',unlock:3},
  {id:'blue',name:'Blue',body:'#7fc5ff',shine:'#c2e8ff',shade:'#4c75bb',unlock:10},
  {id:'green',name:'Green',body:'#a7e062',shine:'#e2ffa4',shade:'#648f42',unlock:23},
  {id:'yellow',name:'Yellow',body:'#ffdf67',shine:'#fff3a5',shade:'#b89246',unlock:40},
];
const palette=[
  ['#503b9b','#9e76fb','#2e1c5b'],['#304a9d','#67b1fa','#1a2458'],
  ['#563b9b','#a680ff','#261c59'],['#3453a2','#71b9fb','#1d2e63'],
  ['#3f3581','#8d75e0','#1c184d'],['#48469e','#7899fc','#272559'],
  ['#424194','#8676ee','#252154'],['#5143a2','#aa82fb','#2e225d'],
];
const floorShape=Array.from({length:24},(_,column)=>{
  const face=Math.floor(column/TRACKS),lo=(column%TRACKS)*CELL-WIDTH/2,hi=lo+CELL;
  const angle=face*2*Math.PI/SIDES,c=Math.cos(angle),s=Math.sin(angle);
  const pt=t=>[t*c+APOTHEM*s,t*s-APOTHEM*c];
  return {face,left:pt(lo+.025),right:pt(hi-.025),outer:[s,-c]};
});
const skyRandom=random(7409);
const stars=Array.from({length:145},()=>[skyRandom(),skyRandom(),skyRandom(),skyRandom()]);

export function drawAlien(ctx,x,y,size,character,{time=0,ground=true,skates=false,front=false,lean=0,fall=false}={}) {
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);ctx.rotate(lean+(fall?.22:0));
  const outline='#171124',phase=ground?Math.sin(time*16):-.34;
  function shape(path,fill) {
    ctx.beginPath();path();ctx.fillStyle=fill;ctx.fill();
    ctx.lineWidth=.037;ctx.strokeStyle=outline;ctx.lineJoin='round';ctx.stroke();
  }
  function ellipse(cx,cy,rx,ry,rotation,fill) {
    shape(()=>ctx.ellipse(cx,cy,rx,ry,rotation,0,Math.PI*2),fill);
  }
  ellipse(-.18,-.18+phase*.075,.11,.195,phase*.37-.16,character.shade);
  ellipse(.16,-.18-phase*.075,.11,.195,phase*.37+.16,character.body);
  ellipse(-.31,-.50+phase*.09,.105,.185,-.48-phase*.18,character.body);
  ellipse(.31,-.49-phase*.09,.104,.185,.50-phase*.19,character.shade);
  ellipse(.015,-.45,.282,.284,-.08,character.body);
  const bob=Math.abs(phase)*.029;
  for(const direction of [-1,1]) {
    ctx.beginPath();
    ctx.moveTo(direction*.16,-1.00-bob);
    ctx.lineTo(direction*.24,-1.24-bob+direction*.018);
    ctx.strokeStyle=outline;ctx.lineWidth=.092;ctx.lineCap='round';ctx.stroke();
    ctx.strokeStyle=character.body;ctx.lineWidth=.042;ctx.stroke();
    ellipse(direction*.25,-1.24-bob+direction*.016,.071,.073,0,character.shine);
  }
  const light=ctx.createLinearGradient(-.3,-1.05,.23,-.47);
  light.addColorStop(0,character.shine);light.addColorStop(.46,character.body);light.addColorStop(1,character.shade);
  ellipse(.015,-.82-bob,.324,.319,-.1,light);
  if(front) {
    ctx.fillStyle=outline;
    for(const dx of [.025,.149]) {
      ctx.beginPath();ctx.ellipse(dx,-.83-bob,.036,.070,0,0,Math.PI*2);ctx.fill();
    }
    ctx.fillStyle='#fff9';ctx.beginPath();ctx.ellipse(-.133,-.943-bob,.074,.029,-.52,0,Math.PI*2);ctx.fill();
  } else {
    ellipse(.02,-.41,.185,.172,0,character.shade);
    ctx.fillStyle='#eed5ff';ctx.beginPath();ctx.moveTo(.02,-.52);ctx.lineTo(.055,-.44);ctx.lineTo(.12,-.41);
    ctx.lineTo(.055,-.37);ctx.lineTo(.02,-.30);ctx.lineTo(-.017,-.37);ctx.lineTo(-.08,-.41);ctx.lineTo(-.017,-.45);ctx.fill();
  }
  if(skates) {
    for(const [dx,dy] of [[-.18,phase*.075],[.16,-phase*.075]]) {
      ellipse(dx,-.052+dy,.13,.053,0,'#6942bb');
      ellipse(dx-.055,.018+dy,.039,.04,0,'#67d9ff');
      ellipse(dx+.062,.018+dy,.039,.04,0,'#a685ff');
    }
  }
  ctx.restore();
}

export function characterCanvas(character,skates=false) {
  const canvas=document.createElement('canvas');
  canvas.width=270;canvas.height=250;
  canvas.setAttribute('aria-hidden','true');
  const g=canvas.getContext('2d');
  g.fillStyle='#05031184';g.beginPath();g.ellipse(135,216,70,13,0,0,Math.PI*2);g.fill();
  drawAlien(g,135,211,149,character,{front:true,skates,time:.12,lean:-.09});
  return canvas;
}

function polygon(g,points) {
  g.beginPath();g.moveTo(points[0][0],points[0][1]);
  for(let i=1;i<points.length;i++)g.lineTo(points[i][0],points[i][1]);
  g.closePath();
}

export function createRenderer(canvas) {
  const g=canvas.getContext('2d',{alpha:false});
  if(!g)throw Error('KyRun requires Canvas 2D.');
  let w=1,h=1,dpr=1,roll=0,cameraX=0,cameraY=0,lastRunner=null, backdrop;
  let lastWidth=0,lastHeight=0,lastQuality;
  function resize(quality) {
    const width=canvas.clientWidth,height=canvas.clientHeight;
    const cap=quality==='high'?2:quality==='low'?1:1.45;
    if(width===lastWidth&&height===lastHeight&&quality===lastQuality)return;
    if(width<1||height<1)return;
    w=lastWidth=width;h=lastHeight=height;lastQuality=quality;
    dpr=Math.min(devicePixelRatio||1,cap,Math.sqrt(2400000/(w*h)));
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    g.setTransform(dpr,0,0,dpr,0,0);
    backdrop=g.createLinearGradient(0,0,w,h*.87);
    backdrop.addColorStop(0,'#21104c');backdrop.addColorStop(.48,'#0d1031');backdrop.addColorStop(1,'#1b0c31');
  }
  function draw(track,runner,settings,dt,overlay=false) {
    const quality=settings.graphics;
    resize(quality);
    g.setTransform(dpr,0,0,dpr,0,0);
    g.fillStyle=backdrop||'#100923';g.fillRect(0,0,w,h);
    drawSky(g,w,h,runner.time,settings.reduced,quality);
    const targetAngle=runner.roll*2*Math.PI/SIDES;
    const [px,py]=crossSection(runner.u,0);
    const a=targetAngle, irX=-Math.sin(a),irY=Math.cos(a);
    const eyeX=px*.68+irX*2.15, eyeY=py*.68+irY*2.15;
    if(lastRunner!==runner) {
      roll=targetAngle;cameraX=eyeX;cameraY=eyeY;lastRunner=runner;
    }
    const follow=1-Math.exp(-Math.min(.08,Math.max(dt,.001))*10.5);
    roll+=(targetAngle-roll)*(settings.reduced ? 1 : follow);
    cameraX+=(eyeX-cameraX)*follow;
    cameraY+=(eyeY-cameraY)*follow;
    const cs=Math.cos(roll),sn=Math.sin(roll), cameraZ=runner.z-8.25;
    const focal=Math.max(h*.82,Math.min(w*.70,h*1.15));
    const horizon=w < h ? .355 : .39;
    function project(x,y,z) {
      const depth=Math.max(.45,z-cameraZ);
      const dx=x-cameraX,dy=y-cameraY;
      return [w*(overlay?.37:.5)+(dx*cs+dy*sn)*focal/depth,
        h*horizon-(-dx*sn+dy*cs)*focal/depth];
    }
    const near=Math.max(0,Math.floor((cameraZ+.6)/ROW));
    const far=Math.floor(runner.z/ROW)+(quality==='low'?16:23);
    track.ensure(far);
    let tileCount=0;
    for(let r=far;r>=near;r--) {
      const row=track.rows[r];
      if(!row)continue;
      const z0=Math.max(cameraZ+.55,r*ROW+.055),z1=(r+1)*ROW-.055;
      if(z0>=z1)continue;
      for(let c=0;c<row.length;c++) {
        const type=row[c];
        if(!type)continue;
        const shape=floorShape[c],key=r*24+c;
        const expiry=runner.crumbling.get(key);
        if(expiry!=null && expiry+.45<runner.time)continue;
        const fall=expiry==null?0:Math.max(0,runner.time-expiry);
        const shift=fall*fall*14;
        const [lx,ly]=shape.left,[rx,ry]=shape.right,[ox,oy]=shape.outer;
        const ax=lx+ox*shift,ay=ly+oy*shift,bx=rx+ox*shift,by=ry+oy*shift;
        const quad=[project(ax,ay,z0),project(bx,by,z0),project(bx,by,z1),project(ax,ay,z1)];
        if(quad.every(pt=>pt[0]<-4)||quad.every(pt=>pt[0]>w+4)||quad.every(pt=>pt[1]<-4)||quad.every(pt=>pt[1]>h+4))continue;
        const [fill,light,dark]=palette[shape.face];
        if (r-near<10) {
          polygon(g,[quad[0],quad[1],project(bx+ox*.20,by+oy*.20,z0),project(ax+ox*.20,ay+oy*.20,z0)]);
          g.fillStyle=dark;g.fill();
        }
        polygon(g,quad);
        g.fillStyle=type===2?(expiry?'#a05aab':'#79517f'):fill;g.fill();
        g.strokeStyle='#191438';g.lineWidth=1;g.stroke();
        g.strokeStyle=(r%4===0||row[(c+1)%row.length]===0)?light:'#a295dc45';
        g.lineWidth=Math.max(.65,Math.min(2.4,40/(z0-cameraZ)));
        g.beginPath();g.moveTo(quad[0][0],quad[0][1]);g.lineTo(quad[1][0],quad[1][1]);
        if(!row[(c+1)%row.length])g.lineTo(quad[2][0],quad[2][1]);g.stroke();
        if(type===2&&r-near<14) {
          g.strokeStyle=expiry?'#ffc0ef':'#e7a0dd';g.lineWidth=1.55;
          g.beginPath();
          for(const [i,t] of [.28,.52,.48,.79].entries()) {
            const u=(i+1)/5;
            const point=project(ax+(bx-ax)*t,ay+(by-ay)*t,z0+(z1-z0)*u);
            if(i===0)g.moveTo(...point);else g.lineTo(...point);
          }
          g.stroke();
        }
        tileCount++;
      }
      const star=track.stars.get(r);
      if(star&&r>=Math.floor((runner.z-1)/ROW)&&!runner.collected.has(r)) {
        const [x,y]=crossSection(star.u,.96);
        const pos=project(x,y,star.z), size=Math.min(16,42/(star.z-cameraZ));
        drawStar(g,pos[0],pos[1],Math.max(1.8,size),settings.reduced?0:runner.time*1.8);
      }
    }

    if(!track.endless&&track.finish-runner.z<ROW*18&&track.finish>=cameraZ+.5) {
      const circle=Array.from({length:SIDES},(_,i)=>{
        const [x,y]=crossSection(i*WIDTH,.15);
        return project(x,y,track.finish);
      });
      polygon(g,circle);g.strokeStyle='#96f4ff';g.lineWidth=3;g.stroke();
    }
    const [sx,sy]=crossSection(runner.u,runner.height);
    const ground=project(px,py,runner.z), feet=project(sx,sy,runner.z);
    const size=focal/(runner.z-cameraZ)*.68;
    if(runner.height>=0) {
      g.fillStyle='rgba(4,3,20,'+(.44/(1+runner.height))+')';
      g.beginPath();g.ellipse(ground[0],ground[1]+2,size*.38,size*.105,0,0,Math.PI*2);g.fill();
    }
    drawAlien(g,feet[0],feet[1],size,settings.character,{time:settings.reduced?0:runner.time,ground:runner.grounded,
      lean:(bodyFace(runner.u)*Math.PI*2/SIDES-roll+Math.PI*9)%(Math.PI*2)-Math.PI,skates:settings.skates,fall:runner.height<0});
    canvas.dataset.tiles=String(tileCount);
  }
  return {draw};
}

function drawStar(g,x,y,r,angle) {
  g.save();g.translate(x,y);g.scale(Math.cos(angle)*.54+.46,1);
  g.beginPath();
  for(let i=0;i<10;i++){
    const t=i*Math.PI/5-Math.PI/2,s=i%2?r*.49:r;
    if(i===0)g.moveTo(Math.cos(t)*s,Math.sin(t)*s);else g.lineTo(Math.cos(t)*s,Math.sin(t)*s);
  }
  g.closePath();g.fillStyle='#ffe07a';g.fill();g.strokeStyle='#fff6c0';g.lineWidth=1;g.stroke();g.restore();
}

function drawSky(g,w,h,time,reduced,quality) {
  for(const [x,y,size,bright] of stars.slice(0,quality==='low'?72:stars.length)) {
    g.globalAlpha=.25+bright*.5+(size>.96&&!reduced?.16*Math.sin(time*2+y*20):0);
    g.fillStyle=bright>.69?'#ded6ff':'#b5b6ee';g.fillRect(x*w,y*h,size>.95?2:1,size>.95?2:1);
  }
  g.globalAlpha=1;
  const radius=Math.min(w,h)*.21;
  const x=w*.95,y=h*.56;
  const planet=g.createRadialGradient(x-radius*.55,y-radius*.45,radius*.04,x,y,radius);
  planet.addColorStop(0,'#746dd2');planet.addColorStop(.52,'#39377c');planet.addColorStop(.91,'#191231');planet.addColorStop(1,'#120b23');
  g.fillStyle=planet;g.beginPath();g.arc(x,y,radius,0,2*Math.PI);g.fill();
  g.strokeStyle='#787cd19d';g.lineWidth=1.4;g.beginPath();g.arc(x,y,radius,Math.PI*.80,Math.PI*1.68);g.stroke();
  for(const [ax,ay,s] of [[.12,.37,.036],[.84,.17,.022],[.59,.84,.015]]) {
    const points=Array.from({length:7},(_,i)=>{
      const a=i*2*Math.PI/7,r=s*Math.min(w,h)*(.76+(i*13%5)*.09);
      return [w*ax+Math.cos(a)*r,h*ay+Math.sin(a)*r];
    });
    polygon(g,points);g.fillStyle='#1b163b';g.fill();g.strokeStyle='#49437a';g.stroke();
  }
}
