import {button,confirmAction,node,row,text} from './app-kit.mjs';
import {LEVELS,ROW,chapters,createTrack,levelChapter,names,bodyFace} from './kyrun-levels.mjs?v=2';
import {advance,STEP,startRunner} from './kyrun-engine.mjs';
import {characterCanvas,createRenderer,runners} from './kyrun-render.mjs?v=2';
import {awardMilestones,finishLevel,freshProgress,loadProgress,milestones,recordStar,saveProgress} from './kyrun-save.mjs';
import {createAudio} from './kyrun-audio.mjs';

const labels = ['Departure','Near orbit','Wall shift','Far orbit','Fractures','Deep space'];
const chaptersHint = [
  'Jump the gaps. Hold Jump a little longer for more airtime.',
  'Look ahead before jumping. Land in the middle of a tile when you can.',
  'Steer onto the next wall to make it your floor.',
  'Look around the tunnel for a clear landing before longer jumps.',
  'Cracked tiles drop shortly after you touch them.',
  'Read the next few rows before committing to a surface.'
];
const bindings = {ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Space:'jump',ArrowUp:'jump',KeyW:'jump'};
const formatDistance = n => Math.floor(n).toLocaleString()+' m';
const formatTime = n => n>=3600 ? Math.floor(n/3600)+' h '+Math.floor(n/60)%60+' min' : Math.floor(n/60)+' min '+Math.floor(n)%60+' s';
const prefersReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mount(host) {
  host.classList.add('kyrun-host');
  const stage=node('section',{className:'kr-stage',attrs:{'aria-label':'KyRun'}});
  stage.tabIndex=0;
  const canvas=node('canvas',{className:'kr-canvas',attrs:{'aria-hidden':'true'}});
  const ui=node('div',{className:'kr-ui'});
  const toast=node('div',{className:'kr-toast',attrs:{role:'status'}});
  stage.append(canvas,ui,toast);host.append(stage);
  let progress=loadProgress();
  const audio=createAudio(()=>progress.settings);
  const renderer=createRenderer(canvas);
  let runner=startRunner(),track=createTrack(1);
  let view='main',returnTo='main',mode='campaign',activeLevel=1;
  let attempt=0,accumulator=0,frameId,last=0,dirty=false,lastSaved=0,lastHud=0;
  let showIntro=0, toastTimer, currentFull=false, disposed=false;
  let frameHud={},pointers=new Map();
  let keys=new Set(),jumpPressed=false,lastJump=false;
  const chosen=()=>runners.find(item=>item.id===progress.selected)??runners[0];
  const earned=()=>Object.keys(progress.completed).length;
  const marked=()=>Math.round(earned()/LEVELS*100);
  const isPlaying=()=>view==='playing';

  function notify(message) {
    toast.textContent=message;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{toast.textContent='';},2100);
  }
  function store() {
    const earned=awardMilestones(progress);
    if(earned.length)notify('Achievement · '+earned.join(' · '));
    if(!saveProgress(progress))notify('Storage is unavailable. Progress is saved for this session only.');
    dirty=false;lastSaved=performance.now();
  }
  const linkHome=()=>node('a',{text:'‹ KyOS',className:'kr-back',attrs:{href:'#home'}});
  const logo=()=>node('div',{text:'KyRun',className:'kr-logo',attrs:{'aria-label':'KyRun'}});
  function action(label,fn,attrs={}) {
    return button(label,()=>{audio.unlock();audio.effect('click');fn();},attrs);
  }
  function chip(value,label) {
    return node('div',{className:'kr-chip',attrs:{'aria-label':label??value}},value);
  }
  function clearInputs(){
    keys.clear();pointers.clear();jumpPressed=false;lastJump=false;
  }
  function show(next) {
    const wasPlaying=view==='playing';
    view=next;stage.dataset.screen=next;
    if(next!=='playing')clearInputs();
    toast.textContent='';
    ui.replaceChildren();
    canvas.hidden=!['main','playing','pause'].includes(next);
    frameHud={};
    if(next==='playing')playHud();
    else if(next==='main')mainMenu();
    else if(next==='modes')modeMenu();
    else if(next==='levels')levelsMenu();
    else if(next==='characters')charactersMenu();
    else if(next==='settings')settingsMenu();
    else if(next==='records')recordsMenu();
    else if(next==='pause')pauseMenu();
    stage.focus({preventScroll:true});
    if(next==='playing'&&!wasPlaying&&!currentFull)stage.scrollIntoView({block:'center',behavior:'instant'});
    paint(1/60);
  }
  function route(next, back='main') {returnTo=back;show(next);}
  function backTo() {show(returnTo);}
  function mainMenu() {
    const top=node('div',{className:'kr-top'},
      linkHome(),node('div',{className:'kr-balance'},chip('★ '+progress.stars,'Stars '+progress.stars),
        chip('♜ '+progress.achievements.length,'Achievements '+progress.achievements.length),
        action(currentFull?'⛶ Exit':'⛶',()=>void fullscreen(),{'aria-label':currentFull?'Exit full screen':'Full screen',title:currentFull?'Exit full screen':'Full screen'})));
    const illustration=node('div',{className:'kr-home-art'},characterCanvas(chosen(),progress.settings.skates));
    const actions=node('div',{className:'kr-launch-actions'},
      action(progress.attempts?'▶ Continue':'▶ Play',()=>startCampaign(progress.highest),{class:'kr-play','aria-label':progress.attempts?'Continue':'Play'}),
      action('Play modes',()=>route('modes'),{class:'kr-text-action'}),
      action('▦  Levels',()=>route('levels'),{'aria-label':'Levels'}),
      action('♧  Characters',()=>route('characters'),{'aria-label':'Characters'}),
      action('⚙  Settings',()=>route('settings'),{'aria-label':'Settings'}),
      action('Progress & achievements',()=>route('records')));
    const progressBar=node('progress',{attrs:{max:LEVELS,value:earned(),'aria-label':'Campaign completion'}});
    const badge=node('div',{className:'kr-profile'},node('strong',{text:'Level '+progress.highest}),progressBar,
      text(earned()+' of '+LEVELS+' levels complete','kr-muted'));
    ui.append(top,logo(),node('div',{className:'kr-home'},illustration,actions),badge);
  }
  function panel(title,content){
    const top=node('div',{className:'kr-top'},action('‹ Back',backTo,{class:'kr-back','aria-label':'Back'}),
      node('div',{className:'kr-balance'},chip('★ '+progress.stars),chip('♜ '+progress.achievements.length)));
    const name=node('h2',{text:title,className:'kr-title'});
    ui.append(top,node('div',{className:'kr-sub-logo'},logo()),name,content);
  }
  function modeMenu() {
    const content=node('div',{className:'kr-mode-cards'},
      modeCard('Campaign','Explore 50 tunnel courses. Pick up from Level '+progress.highest+'.',()=>startCampaign(progress.highest),'Continue campaign'),
      modeCard('Endless','A new flight path on every attempt. Best: '+formatDistance(progress.endlessBest)+'.',()=>startEndless(true),'Start Endless'));
    panel('Play modes',content);
  }
  function modeCard(name,detail,call,label) {
    return node('section',{className:'kr-card'},node('h3',{text:name}),text(detail,'kr-muted'),action(label,call,{class:'kr-play'}));
  }
  function levelsMenu() {
    const content=node('div',{className:'kr-levels'},
      text(earned()+' / '+LEVELS+' completed · '+marked()+'%','kr-muted'));
    for(const [chapter,name] of chapters.entries()) {
      const group=node('section',{className:'kr-level-group'},node('h3',{text:name}));
      const grid=node('div',{className:'kr-level-grid'});
      for(let number=1;number<=LEVELS;number++) {
        if(levelChapter(number)!==chapter)continue;
        const completed=progress.completed[number];
        const locked=number>progress.highest;
        const isCurrent=number===progress.highest;
        const state=locked?'Locked':completed?'Completed':isCurrent?'Current':'Available';
        const level=action('',()=>startCampaign(number),{disabled:locked,'data-state':state.toLowerCase(),
          'aria-label':'Level '+number+' '+names[number-1]+' · '+state,title:names[number-1]+' · '+state});
        level.append(node('strong',{text:(completed?'✓ ':'')+String(number).padStart(2,'0')}),node('small',{text:state}));
        grid.append(level);
      }
      group.append(grid);content.append(group);
    }
    panel('Select a level',content);
  }
  function charactersMenu() {
    const grid=node('div',{className:'kr-characters'});
    for(const character of runners) {
      const isEquipped=character.id===progress.selected,locked=earned()<character.unlock;
      const card=node('section',{className:'kr-card kr-character',attrs:{'data-equipped':String(isEquipped)}},
        characterCanvas(character,isEquipped&&progress.settings.skates),node('h3',{text:character.name}));
      card.append(action(isEquipped?'✓ Equipped':locked?'Finish '+character.unlock+' levels':'Equip',()=>{
        progress.selected=character.id;store();show('characters');
      },{disabled:isEquipped||locked,'aria-label':locked?character.name+' unlocks after '+character.unlock+' levels':
        isEquipped?character.name+' equipped':'Equip '+character.name}));
      grid.append(card);
    }
    const equipment=node('div',{className:'kr-equipment'},node('strong',{text:'Roller skates'}),
      text('Free from Level 1 · +30% forward speed','kr-muted'),
      action(progress.settings.skates?'Remove skates':'Equip skates',()=>{toggleSkates();show('characters');}));
    panel('Characters',node('div',{className:'kr-panel-body'},grid,equipment));
  }
  function settingsMenu() {
    const content=node('div',{className:'kr-settings'});
    const audioCard=node('section',{className:'kr-card'},node('h3',{text:'Audio'}));
    for(const [key,caption] of [['master','Master volume'],['music','Music volume'],['effects','Sound effects volume']]) {
      const output=node('output',{text:progress.settings[key]+'%'});
      const input=node('input',{attrs:{type:'range',min:0,max:100,value:progress.settings[key],'aria-label':caption}});
      input.addEventListener('input',()=>{audio.unlock();progress.settings[key]=Number(input.value);output.textContent=input.value+'%';audio.update();store();});
      audioCard.append(node('label',{className:'kr-setting-row'},node('span',{text:caption}),input,output));
    }
    audioCard.append(toggleSetting('mute','Mute'));
    const display=node('section',{className:'kr-card'},node('h3',{text:'Display & equipment'}));
    const graphics=node('select',{attrs:{'aria-label':'Graphics quality'}});
    for(const [key,title] of [['low','Low'],['balanced','Balanced'],['high','High']])graphics.add(new Option(title,key));
    graphics.value=progress.settings.graphics;
    graphics.addEventListener('change',()=>{progress.settings.graphics=graphics.value;store();paint(1/60);});
    display.append(node('label',{className:'kr-setting-row'},node('span',{text:'Graphics quality'}),graphics),
      toggleSetting('reduced','Reduced effects'),toggleSetting('skates','Roller skates'),action(currentFull?'Exit full screen':'Full screen',()=>void fullscreen()));
    const controls=node('section',{className:'kr-card'},node('h3',{text:'Controls'}),
      text('Mac · ← / A and → / D to steer, Space / W / ↑ to jump, Esc to pause, R to restart, Shift for skates.','kr-muted'),
      text('iPhone · Hold ‹ or › to steer. Press Jump with your other thumb. Skates and Pause are above the runner.','kr-muted'));
    const reset=node('section',{className:'kr-card'},node('h3',{text:'Game data'}),
      text('Progress stays in this browser.','kr-muted'),action('Reset game progress',()=>{
        confirmAction(stage,'Reset KyRun progress?','This clears completed levels, rewards, settings and personal records on this device.',()=>{
          progress=freshProgress();mode='campaign';activeLevel=1;runner=startRunner();track=createTrack(1);
          audio.update();store();show('main');notify('KyRun progress reset.');
        },'Reset progress');
      },{'data-danger':true}));
    content.append(audioCard,display,controls,reset);panel('Settings',content);
  }
  function toggleSetting(key,label) {
    const field=node('input',{attrs:{type:'checkbox','aria-label':label}});field.checked=progress.settings[key];
    field.addEventListener('change',()=>{audio.unlock();progress.settings[key]=field.checked;audio.update();store();paint(1/60);});
    return node('label',{className:'kr-setting-row'},node('span',{text:label}),field);
  }
  function recordsMenu() {
    const stats=[['Levels completed',earned()+' / '+LEVELS],['Total attempts',progress.attempts],['Total distance',formatDistance(progress.distance)],
      ['Endless best',formatDistance(progress.endlessBest)],['Endless best score',(progress.endlessScore??0).toLocaleString()],['Total play time',formatTime(progress.seconds)],['Stars earned',progress.stars]];
    const cards=node('div',{className:'kr-stats'});
    for(const [label,value] of stats)cards.append(node('div',{className:'kr-card'},node('strong',{text:String(value)}),text(label,'kr-muted')));
    const awards=node('div',{className:'kr-achievements'});
    for(const [key,title,detail] of milestones)awards.append(node('div',{className:'kr-card',attrs:{'data-earned':String(progress.achievements.includes(key))}},
      node('strong',{text:(progress.achievements.includes(key)?'✓ ':'')+title}),text(detail,'kr-muted')));
    panel('Progress & achievements',node('div',{className:'kr-panel-body'},cards,node('h3',{text:'Achievements'}),awards));
  }
  function playHud() {
    const label=node('strong',{text:mode==='campaign'?'Level '+activeLevel:'Endless'});
    const heading=node('span',{text:mode==='campaign'?names[activeLevel-1]:'Deep space',className:'kr-muted'});
    const levelInfo=node('div',{className:'kr-chip kr-level-label'},label,heading);
    const score=node('strong',{text:'0'});
    const bar=node('div',{className:'kr-chip kr-score'},text(mode==='campaign'?'Score':'Distance','kr-muted'),score);
    const best=node('span',{className:'kr-muted'});
    bar.append(best);
    const toggler=action('Skates',()=>toggleSkates(),{'aria-label':'Roller skates','aria-pressed':String(progress.settings.skates)});
    const screen=action('⛶',()=>void fullscreen(),{'aria-label':'Full screen'});
    const pause=action('Ⅱ Pause',()=>pauseGame(),{'aria-label':'Pause'});
    const top=node('div',{className:'kr-hud'},levelInfo,bar,node('div',{className:'kr-hud-actions'},toggler,screen,pause));
    const hint=node('p',{className:'kr-hint'});
    const progressBar=node('progress',{className:'kr-run-progress',attrs:{max:100,value:0,'aria-label':'Level progress',hidden:mode==='endless'}});
    const touch=node('div',{className:'kr-touch',attrs:{'aria-label':'Touch controls'}},
      node('div',{className:'kr-steer'},touchKey('‹','left','Move left'),touchKey('›','right','Move right')),
      touchKey('↑ Jump','jump','Jump'));
    ui.append(top,hint,touch,progressBar);
    frameHud={score,best,toggler,hint,progressBar};
    syncHud();
  }
  function touchKey(label, key, description) {
    const el=node('button',{text:label,attrs:{type:'button','aria-label':description,'data-control':key}});
    el.addEventListener('pointerdown',event=>{
      if(view!=='playing'||event.button!==0)return;
      event.preventDefault();
      pointers.set(event.pointerId,key);
      el.setPointerCapture(event.pointerId);
      el.dataset.down='true';
      if(key==='jump')jumpPressed=true;
    });
    function release(event){
      pointers.delete(event.pointerId);
      if(![...pointers.values()].includes(key))el.dataset.down='false';
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(name,release);
    el.addEventListener('keydown',event=>{
      if(!['Enter','Space'].includes(event.code))return;
      event.preventDefault();event.stopPropagation();
      keys.add('control:'+key);
      if(key==='jump'&&!event.repeat)jumpPressed=true;
    });
    el.addEventListener('keyup',event=>{if(['Enter','Space'].includes(event.code))keys.delete('control:'+key);});
    return el;
  }
  function syncHud() {
    if(!frameHud.score)return;
    const score=Math.floor(runner.distance*10+runner.stars*125);
    frameHud.score.textContent=mode==='campaign'?String(score).padStart(5,'0'):formatDistance(runner.distance);
    frameHud.best.textContent=mode==='endless'?'Score '+score.toLocaleString()+' · Best score '+(progress.endlessScore??0).toLocaleString():'★ '+runner.stars;
    frameHud.toggler.setAttribute('aria-pressed',String(progress.settings.skates));
    frameHud.toggler.textContent=progress.settings.skates?'Skates on':'Skates off';
    frameHud.hint.textContent=performance.now()<showIntro? mode==='campaign'?chaptersHint[levelChapter(activeLevel)]:'Steer, jump and watch the next landing.':'';
    if(mode==='campaign')frameHud.progressBar.value=Math.min(100,runner.z/track.finish*100);
  }
  function pauseMenu() {
    const content=node('div',{className:'kr-pause-card kr-card'},
      node('h2',{text:'Paused'}),
      text(mode==='campaign'?'Level '+activeLevel+' · '+names[activeLevel-1]:'Endless · '+formatDistance(runner.distance),'kr-muted'),
      action('Resume',()=>show('playing'),{class:'kr-play'}),
      action(mode==='endless'?'Restart Endless':'Restart level',restart),
      action('Level selection',()=>route('levels','pause')),
      action('Settings',()=>route('settings','pause')),
      action('Main menu',()=>{store();show('main');}),
      linkHome());
    ui.append(content);
  }
  function pauseGame() {if(view==='playing'){store();show('pause');}}
  function startCampaign(level) {
    activeLevel=level;mode='campaign';progress.current=level;track=createTrack(level);
    beginAttempt();show('playing');applyPreferredFull();
  }
  function startEndless(first=false) {
    mode='endless';
    if(first||!track.endless)track=createTrack(1,true,crypto.getRandomValues(new Uint32Array(1))[0]);
    beginAttempt();show('playing');applyPreferredFull();
  }
  function beginAttempt() {
    runner=startRunner();attempt++;progress.attempts++;
    accumulator=0;showIntro=performance.now()+4100;store();
  }
  function restart() {
    if(mode==='endless')startEndless(true);
    else startCampaign(activeLevel);
  }
  function toggleSkates() {
    progress.settings.skates=!progress.settings.skates;store();syncHud();paint(1/60);
  }

  async function fullscreen({preference = true} = {}) {
    if(currentFull) {
      if(preference)progress.settings.fullscreen=false;
      if(document.fullscreenElement===stage)await document.exitFullscreen().catch(()=>{});
      stage.classList.remove('kr-theater');currentFull=false;
    } else {
      if(preference)progress.settings.fullscreen=true;
      try {
        if(!stage.requestFullscreen)throw Error('Unavailable');
        await stage.requestFullscreen();
        currentFull=true;
      } catch {
        if(disposed)return;
        stage.classList.add('kr-theater');currentFull=true;
      }
    }
    if(disposed)return;
    store();
    if(view==='settings'||view==='main')show(view);
    else paint(1/60);
  }
  function applyPreferredFull() {if(progress.settings.fullscreen&&!currentFull)void fullscreen({preference:false});}
  function fullscreenChanged() {
    const left=currentFull&&document.fullscreenElement!==stage&&!stage.classList.contains('kr-theater');
    currentFull=document.fullscreenElement===stage||stage.classList.contains('kr-theater');
    if(left&&view==='playing')pauseGame();
    if(view==='settings'||view==='main')show(view);
  }

  function inputDown(event) {
    if(!['playing','pause'].includes(view)||event.metaKey||event.ctrlKey||event.altKey)return;
    if(event.code==='Escape') {
      event.preventDefault();
      if(!event.repeat) {if(isPlaying())pauseGame();else show('playing');}
      return;
    }
    if(!isPlaying()) return;
    if(bindings[event.code]) {
      event.preventDefault();
      keys.add(event.code);
      if(bindings[event.code]==='jump'&&!event.repeat)jumpPressed=true;
    } else if(event.code==='KeyR'||event.code==='ShiftLeft'||event.code==='ShiftRight') {
      event.preventDefault();
      if(!event.repeat) {
        if(event.code==='KeyR')restart();
        else toggleSkates();
      }
    }
  }
  function inputUp(event) {keys.delete(event.code);}
  function has(key) {return [...keys].some(code=>bindings[code]===key||code==='control:'+key)||[...pointers.values()].includes(key);}
  function changedVisibility() {if(document.hidden)pauseGame();}
  function sleep() {pauseGame();}
  function pagehide() {if(dirty)store();}
  function paint(dt) {
    if(canvas.hidden)return;
    const demo=view==='main';
    renderer.draw(demo?menuTrack:track,demo?menuRunner:runner,
      {...progress.settings,reduced:progress.settings.reduced||prefersReduced(),character:chosen()},dt,demo);
  }
  function loop(now) {
    frameId=requestAnimationFrame(loop);
    const dt=Math.min(.085,Math.max(0,(now-(last||now))/1000));last=now;
    const play=isPlaying();
    audio.tick(play||view==='main');
    if(play) {
      accumulator+=dt;
      const left=has('left'),right=has('right'),jump=has('jump');
      const pressed=jumpPressed||jump&&!lastJump;
      lastJump=jump;
      if(accumulator>=STEP)jumpPressed=false;
      let first=true,changed=false;
      while(accumulator>=STEP) {
        const before=runner.distance;
        const events=advance(track,runner,{left,right,jump,jumpPressed:first&&pressed,skates:progress.settings.skates});
        first=false;accumulator-=STEP;
        progress.seconds+=STEP;progress.distance+=runner.distance-before;dirty=true;
        if(mode==='endless') {
          progress.endlessBest=Math.max(progress.endlessBest,runner.distance);
          progress.endlessScore=Math.max(progress.endlessScore??0,Math.floor(runner.distance*10+runner.stars*125));
        }
        if(events.includes('wall'))progress.turns++;
        if(events.includes('star')){
          runner.sparkAt=runner.time;
          recordStar(progress,track,Math.floor(runner.z/ROW));
        }
        for(const type of ['jump','star','crumble','fall','finish'])if(events.includes(type))audio.effect(type);
        if(events.includes('fall')) {
          if(mode==='endless')track=createTrack(1,true,crypto.getRandomValues(new Uint32Array(1))[0]);
          beginAttempt();showIntro=0;notify('Retrying');changed=true;break;
        }
        if(events.includes('finish')) {
          const level=activeLevel;
          finishLevel(progress,level,runner.time,runner.stars);store();
          if(level<LEVELS){startCampaign(level+1);notify('Level '+level+' complete');}
          else {show('main');notify('Campaign complete · All 50 levels');}
          changed=true;break;
        }
      }
      if(now-lastHud>75||changed){lastHud=now;syncHud();}
      if(dirty&&now-lastSaved>1700)store();
      stage.dataset.level=String(activeLevel);
      stage.dataset.wall=String(bodyFace(runner.u));
      stage.dataset.distance=String(Math.floor(runner.distance));
      stage.dataset.air=String(!runner.grounded);
      stage.dataset.attempt=String(attempt);
      paint(dt);
    } else if(view==='main'&&now-lastHud>40) {
      lastHud=now;
      menuRunner.time+=.04;
      paint(dt);
    }
  }

  const menuTrack=createTrack(13);
  const menuRunner=startRunner();
  menuRunner.z=42.8;
  stage.addEventListener('contextmenu',event=>{if(view==='playing')event.preventDefault();});
  document.addEventListener('keydown',inputDown);
  document.addEventListener('keyup',inputUp);
  document.addEventListener('visibilitychange',changedVisibility);
  document.addEventListener('fullscreenchange',fullscreenChanged);
  window.addEventListener('blur',sleep);
  window.addEventListener('pagehide',pagehide);
  show('main');
  stage.scrollIntoView({block:'start',behavior:'instant'});
  frameId=requestAnimationFrame(loop);
  return ()=>{
    disposed=true;pagehide();cancelAnimationFrame(frameId);clearTimeout(toastTimer);audio.stop();clearInputs();
    if(document.fullscreenElement===stage)void document.exitFullscreen().catch(()=>{});
    stage.classList.remove('kr-theater');
    document.removeEventListener('keydown',inputDown);
    document.removeEventListener('keyup',inputUp);
    document.removeEventListener('visibilitychange',changedVisibility);
    document.removeEventListener('fullscreenchange',fullscreenChanged);
    window.removeEventListener('blur',sleep);
    window.removeEventListener('pagehide',pagehide);
  };
}
