import {button,confirmAction,input,node,row,select,text,title} from './app-kit.mjs';
import {boardSignature,colOf,conflicts,difficulties,rowOf,sizes,solveLogic,topology,unitName} from './kyqueens-model.mjs';
import {backupPuzzle,classicLength,classicPuzzle,dailyDate,dailyPuzzle,dayAt,dayNumber} from './kyqueens-campaign.mjs?v=2';
import {changedMark,createTapHandler,pointerBoard} from './kyqueens-input.mjs';
import {awards,crowns,finishPuzzle,getProgress,initial,marks,saveProgress,streaks,themes} from './kyqueens-progress.mjs';
import {queensSound} from './kyqueens-sound.mjs';

const modeNames={classic:'Classic',daily:'Daily Challenge',endless:'Endless',time:'Time Challenge'};
const dateText=key=>new Intl.DateTimeFormat(undefined,{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(key+'T00:00:00Z'));
const timeText=ms=> {
  const seconds=Math.floor(Math.max(0,ms)/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
};
const crownShapes={
  classic:'M4 17 2 6l5 3 5-6 5 6 5-3-2 11H4Zm1 0v4h14v-4',
  pointed:'M3 18 2 8l5 3 5-9 5 9 5-3-1 10H3Zm2 0v3h14v-3',
  round:'M4 19 2 9a2 2 0 0 1 3-2l3 4 2-6a2 2 0 0 1 4 0l2 6 3-4a2 2 0 0 1 3 2l-2 10H4Z',
};
const colors={
  pastel:['#91afd7','#e4bd58','#75bbac','#a497cc','#d697ad','#a2bd7c','#78b4d4','#e1a470','#af99b9','#90babf','#b8be72','#e6a099'],
  dark:['#577cab','#a48131','#398b7b','#7a69b1','#9f5674','#6d914d','#357994','#a96838','#92679e','#5a8795','#828a42','#aa5d54'],
  kyos:['#7778bf','#b69255','#5895ab','#a873cb','#bb679c','#88a377','#5484c2','#b58691','#8a68a4','#71a1b3','#a8a267','#bb7487'],
  vibrant:['#659ae5','#f1b63f','#53b99c','#a471e4','#ed85a9','#9ac857','#5fbad8','#e99853','#b178b7','#78b6aa','#bec65e','#dc786c'],
  contrast:['#426ca7','#8f6300','#146b6a','#694aa5','#8f3c63','#466825','#186b91','#985225','#754273','#28696b','#68611b','#983b30'],
  accessible:['#69a8d5','#dca748','#80b891','#aa96ce','#cc91b1','#aeb863','#568db8','#bd8750','#8e80b2','#69a8a4','#c1aa70','#c9827e'],
};
const regionGlyph='123456789ABC';
function markIcon(type,value) {
  const el=document.createElementNS('http://www.w3.org/2000/svg','svg');
  el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');
  el.setAttribute('class',type==='crown'?'qq-crown':'qq-mark');
  const path=document.createElementNS(el.namespaceURI,'path');
  if(type==='crown'){
    path.setAttribute('d',crownShapes[value]??crownShapes.classic);
    path.setAttribute('fill','#f9c64e');path.setAttribute('stroke','#fffdf6');path.setAttribute('stroke-width','1.55');
  }else{
    path.setAttribute('d',value==='dot'?'M12 12h.01':value==='dash'?'M6 12h12':'m6 6 12 12M18 6 6 18');
    path.setAttribute('fill','none');path.setAttribute('stroke','#fff');path.setAttribute('stroke-width',value==='dot'?'7':'3.8');
  }
  path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');el.append(path);
  return el;
}

export function mount(host) {
  let state=getProgress(),session=null,view='home',backView='home',logic,highlight=null,hintStep=0;
  let loading=null,request=0,token=0,lastCheckpoint=performance.now(),activeAt=null,autoTimer;
  let surface=null,taps=null,removeBoard=null,preview=null,dragStart=null,undoButton,redoButton,timerLabel,countLabel,hintBox,buttons=[];
  const shell=node('section',{className:'qq-shell',attrs:{'aria-label':'KyQueens'}});
  const notice=node('p',{className:'qq-notice',attrs:{role:'status'}});
  const content=node('div',{className:'qq-content'});
  const audio=queensSound(()=>state.settings);
  host.append(shell);
  shell.append(content,notice);
  shell.addEventListener('pointerdown',audio.unlock);
  shell.addEventListener('keydown',audio.unlock);

  function save() {
    if(!saveProgress(state))notice.textContent='This browser could not save your changes. Keep this page open while you play.';
  }
  function updateClock(){
    if(activeAt!=null&&session&&!session.done){
      const now=performance.now(),delta=Math.max(0,now-activeAt);
      session.elapsed+=delta;state.stats.playMs+=delta;activeAt=now;
    }
    if(timerLabel&&session)timerLabel.textContent=timeText(session.elapsed);
  }
  function setTimer(){
    activeAt=view==='play'&&session&&!session.done&&!document.hidden?performance.now():null;
  }
  function visibility(){
    if(document.hidden){updateClock();activeAt=null;save();}
    else setTimer();
  }
  const clockId=setInterval(()=>{
    updateClock();audio.tick(view==='play'&&!document.hidden);
    if(view==='play'&&performance.now()-lastCheckpoint>4000){lastCheckpoint=performance.now();save();}
  },230);

  function clearBoard({flush=false}={}) {
    if(flush)taps?.flush();else taps?.cancel();
    removeBoard?.();removeBoard=null;taps=null;surface=null;dragStart=null;preview=null;
    buttons=[];timerLabel=null;countLabel=null;hintBox=null;
  }
  function go(next,{focus=true}={}){
    updateClock();
    clearTimeout(autoTimer);
    clearBoard({flush:next!=='win'&&next!=='play'});
    if(next!=='loading'&&loading){loading.terminate();loading=null;request++;}
    view=next;token++;
    shell.dataset.theme=state.settings.theme;
    shell.dataset.reduced=String(state.settings.reduced);
    shell.dataset.view=view;
    notice.textContent='';
    content.replaceChildren();
    setTimer();
    ({
      home:homeMenu,levels:levelsMenu,endless:()=>setup('endless'),time:()=>setup('time'),
      daily:dailyMenu,stats:statistics,awards:achievementMenu,settings:settingsMenu,help:helpMenu,
      play:drawPlay,pause:pauseMenu,win:winMenu,loading:loadingMenu,
    }[next]??homeMenu)();
    if(focus)content.querySelector('[data-focus]')?.focus({preventScroll:true});
    save();
  }
  function action(label,fn,attrs={}){return button(label,fn,attrs);}
  const mainLink=()=>node('a',{text:'‹ KyOS',className:'qq-back',attrs:{href:'#home'}});
  function header(name,back='home'){
    const goBack=action('‹ Back',()=>go(back),{class:'qq-back','aria-label':'Back'});
    content.append(node('header',{className:'qq-header'},goBack,node('h2',{text:name,attrs:{tabindex:-1,'data-focus':true}}),node('span')));
  }
  function homeMenu(){
    const top=node('header',{className:'qq-header'},mainLink(),node('span'),action('⚙',()=>{backView='home';go('settings');},{'aria-label':'Settings',class:'qq-icon'}));
    const emblem=node('div',{className:'qq-emblem'},markIcon('crown','classic'));
    const resume=state.resume&&state.drafts[state.resume]&&!state.drafts[state.resume].done?state.drafts[state.resume]:null;
    const hero=node('div',{className:'qq-hero'},emblem,node('h2',{text:'KyQueens',attrs:{tabindex:-1,'data-focus':true}}),
      text('One crown per region. Every placement counts.','qq-soft'));
    const play=action('Continue',()=>resume?open(resume.mode,resume.level,resume.board):open('classic',state.highest),{class:'qq-primary'});
    const actions=node('div',{className:'qq-menu-grid'},
      ...[['Level selection','levels','Replay any unlocked level'],['Daily Challenge','daily','A shared puzzle each day'],
        ['Endless','endless','Choose a board and deduction level'],['Time Challenge','time','Race your personal best'],
        ['Statistics','stats','Times, streaks and records'],['Achievements','awards','Milestones and rewards']]
      .map(([name,dest,description])=>{
        const item=action(name,()=>go(dest),{class:'qq-menu-item'});
        item.append(node('small',{text:description}));
        return item;
      }));
    content.append(top,hero,node('div',{className:'qq-continue'},play,text(resume?sessionTitle(resume):'Classic · Level '+state.highest,'qq-soft')),actions);
  }

  function sessionTitle(current=session){
    if(current.mode==='classic')return 'Level '+current.level;
    if(current.mode==='daily')return dateText(current.level);
    return modeNames[current.mode];
  }
  const keyFor=(mode,level)=>mode+':'+level;
  function newSession(mode,level,board,extras={}){
    return {mode,level,board,key:keyFor(mode,level),elapsed:0,queens:[],marks:[],ignoredAuto:[],undo:[],redo:[],hints:0,mistakes:0,done:false,...extras};
  }
  function open(mode,level,given,extras={}){
    updateClock();
    const key=keyFor(mode,level);
    const saved=state.drafts[key];
    const board=given??saved?.board??(mode==='daily'?dailyPuzzle(level):classicPuzzle(level));
    session=saved&&!saved.done?saved:newSession(mode,level,board,extras);
    state.drafts[key]=session;
    state.resume=key;
    const backlog=Object.keys(state.drafts).filter(k=>k!==key);
    for(const old of backlog.slice(0,Math.max(0,backlog.length-17)))delete state.drafts[old];
    logic=topology(board.n,board.regions);
    highlight=null;hintStep=0;
    go('play');
  }

  let levelPage=0;
  function levelsMenu(){
    header('Classic levels');
    const pageSize=24,first=levelPage*pageSize+1;
    const pages=Math.ceil(Math.max(classicLength,state.highest+1)/pageSize);
    const previous=action('Previous',()=>{levelPage--;go('levels');},{disabled:levelPage===0});
    const next=action('Next',()=>{levelPage++;go('levels');},{disabled:levelPage>=pages-1});
    const group=node('div',{className:'qq-level-grid'});
    for(let level=first;level<first+pageSize;level++){
      const done=state.completed[level],locked=level>state.highest;
      const item=action(String(level),()=>open('classic',level),{disabled:locked,class:'qq-level',
        'data-state':done?'done':locked?'locked':'ready','aria-label':'Level '+level+(done?' completed':locked?' locked':' unlocked')});
      if(done)item.append(node('small',{text:'✓ '+timeText(done.time)}));
      group.append(item);
    }
    content.append(text('Unlocked through level '+state.highest,'qq-caption'),
      node('div',{className:'qq-page'},previous,node('strong',{text:first+'–'+(first+pageSize-1)}),next),group);
  }

  let dailyOffset=0;
  function dailyMenu(){
    header('Daily Challenge');
    const today=dayNumber(dailyDate()), chosen=dayAt(today-dailyOffset);
    const range=streaks(state.daily);
    content.append(text(range.current+' day streak · Best '+range.longest,'qq-caption'),
      node('div',{className:'qq-page'},action('Earlier',()=>{dailyOffset++;go('daily');}),node('strong',{text:dateText(chosen)}),
        action('Later',()=>{dailyOffset--;go('daily');},{disabled:dailyOffset===0})),
      text(state.daily[chosen]?'Completed · '+timeText(state.daily[chosen].time):'One shared board for this date, anywhere in the world.','qq-caption'),
      node('div',{className:'qq-continue'},action(state.daily[chosen]?'Replay puzzle':'Play daily puzzle',()=>open('daily',chosen),{class:'qq-primary'})),
      text('Daily puzzles change at midnight UTC.','qq-caption'));
  }

  function setup(mode){
    header(modeNames[mode]);
    const size=select('Grid size',sizes.map(n=>[n,n+' × '+n]),state[mode+'Size']??6);
    const tier=select('Deduction level',difficulties.map((name,i)=>[i,name]),state[mode+'Tier']??1);
    const showClock=input('Show timer','checkbox');
    showClock.checked=state[mode+'Clock']??state.settings.timer;
    const existing=Object.values(state.drafts).reverse().find(draft=>draft.mode===mode&&!draft.done);
    content.append(node('div',{className:'qq-form'},
      node('label',{},'Grid size',size),node('label',{},'Deduction level',tier),
      ...(mode==='time'?[node('label',{},'Show timer',showClock)]:[]),
      action('New puzzle',()=>{
        state[mode+'Size']=Number(size.value);state[mode+'Tier']=Number(tier.value);state[mode+'Clock']=showClock.checked;
        void generate(mode,Number(size.value),Number(tier.value),showClock.checked);
      },{class:'qq-primary'}),
      ...(existing?[action('Resume '+modeNames[mode],()=>open(mode,existing.level,existing.board))]:[])));
  }
  function loadingMenu(){
    header('Preparing a puzzle','home');
    content.append(text('Checking the layout for a unique solution and a logical path.','qq-caption'));
  }
  async function generate(mode,n,tier,showClock){
    state.serial++;
    const serial=state.serial,seed=crypto.randomUUID()+'|'+serial;
    const signature=state.lastGenerated?.n===n?state.lastGenerated.signature:null;
    go('loading');
    const current=++request;
    const board=await new Promise(resolve=>{
      try{
        const worker=new Worker(new URL('./kyqueens-worker.mjs',import.meta.url),{type:'module'});
        loading=worker;
        const timeout=setTimeout(()=>{worker.terminate();resolve(null);},2900);
        worker.onmessage=({data})=>{clearTimeout(timeout);worker.terminate();resolve(data);};
        worker.onerror=()=>{clearTimeout(timeout);worker.terminate();resolve(null);};
        worker.postMessage({n,tier,seed,previous:signature});
      }catch{resolve(null);}
    });
    if(current!==request||view!=='loading')return;
    loading=null;
    let next=board??backupPuzzle(n,tier,seed);
    if(boardSignature(next.regions,n)===signature)next=backupPuzzle(n,tier,seed+' alternate');
    state.lastGenerated={n,signature:boardSignature(next.regions,n)};
    open(mode,serial,next,{tier,showClock});
  }

  function snapshot(){return {queens:[...session.queens],marks:[...session.marks],ignoredAuto:[...(session.ignoredAuto??[])]};}
  function restore(value){session.queens=value.queens;session.marks=value.marks;session.ignoredAuto=value.ignoredAuto??[];}
  function change(index,queen){
    if(session.done)return;
    const previous=snapshot();
    if(!queen&&autoMark(index)&&!previous.marks.includes(index)){
      const ignored=new Set(previous.ignoredAuto);
      if(ignored.has(index))ignored.delete(index);else ignored.add(index);
      session.ignoredAuto=[...ignored];
      audio.effect('x');highlight=null;hintStep=0;commit(previous);return;
    }
    const next=changedMark(previous,index,queen);
    if(previous.queens.length===next.queens.length&&previous.marks.length===next.marks.length)return;
    restore({...next,ignoredAuto:queen?[]:previous.ignoredAuto});
    hintStep=0;highlight=null;
    if(queen&&next.queens.includes(index)){
      state.stats.queens++;
      const wrong=next.queens.some(i=>conflicts(index,i,session.board.regions,session.board.n))||
        (state.settings.check&&!session.board.solution.includes(index));
      if(wrong){session.mistakes++;state.stats.mistakes++;}audio.effect(wrong?'conflict':'queen');
    }else if(!queen)audio.effect('x');
    commit(previous);
  }
  function commit(previous){
    session.undo.push(previous);
    if(session.undo.length>60)session.undo.shift();
    session.redo=[];
    save();
    renderBoard();
    testWin();
  }
  function undo(redo=false){
    taps?.cancel();dragStart=null;highlight=null;hintStep=0;
    const from=redo?session.redo:session.undo,to=redo?session.undo:session.redo;
    if(!from.length||session.done)return;
    to.push(snapshot());restore(from.pop());save();renderBoard();testWin();
  }
  function autoMark(index){return state.settings.autoX&&!session.queens.includes(index)&&session.queens.some(q=>conflicts(q,index,session.board.regions,session.board.n));}
  function addDrag(index){
    if(!dragStart||session.done||session.queens.includes(index)||session.marks.includes(index))return;
    if(autoMark(index)&&!session.ignoredAuto?.includes(index))return;
    session.marks.push(index);
    renderBoard();
  }
  function finishDrag(){
    if(!dragStart)return;
    const previous=dragStart;dragStart=null;
    if(session.marks.length!==previous.marks.length){highlight=null;hintStep=0;audio.effect('x');commit(previous);}
  }
  function restart(){
    taps?.cancel();updateClock();
    confirmAction(shell,'Restart this puzzle?','Clears the crowns, marks and timer for this attempt.',()=>{
      const {mode,level,board,key,tier,showClock}=session;
      const replacement=newSession(mode,level,board,{tier,showClock});
      state.drafts[key]=replacement;
      open(mode,level,board);
    },'Restart');
  }

  function locate(index){return 'row '+(rowOf(index,session.board.n)+1)+', column '+(colOf(index,session.board.n)+1);}
  function drawPlay(){
    const {n,regions}=session.board;
    const help=action('?',()=>{backView='play';go('help');},{'aria-label':'Rules and tutorial',class:'qq-icon'});
    const config=action('⚙',()=>{backView='play';go('settings');},{'aria-label':'Settings',class:'qq-icon'});
    const h=node('h2',{text:sessionTitle(),attrs:{tabindex:-1,'data-focus':true}});
    content.append(node('header',{className:'qq-header'},help,h,config));
    timerLabel=node('time',{text:timeText(session.elapsed),attrs:{'aria-label':'Elapsed time'}});
    timerLabel.hidden=!(session.mode==='time'?(session.showClock??state.settings.timer):state.settings.timer);
    countLabel=node('strong',{attrs:{'aria-live':'polite'}});
    const meta=node('div',{className:'qq-meta'},node('span',{className:'qq-count'},markIcon('crown',state.settings.crown),countLabel),
      text(n+'×'+n+' · '+session.board.difficulty,'qq-soft'),timerLabel);
    const rules=node('div',{className:'qq-rules'},node('span',{text:'One per row & column'}),node('span',{text:'One per region'}),node('span',{text:'Crowns never touch'}));
    surface=node('div',{className:'qq-board',attrs:{role:'group','aria-label':n+' by '+n+' puzzle',style:'--n:'+n}});
    buttons=regions.map((region,index)=>{
      const square=node('button',{className:'qq-square',attrs:{type:'button','data-square':index,tabindex:index===0?0:-1}});
      square.style.setProperty('--tile',colors[state.settings.theme][region]);
      square.addEventListener('keydown',event=>keyboard(event,index));
      surface.append(square);
      return square;
    });
    taps=createTapHandler({single:index=>change(index,false),double:index=>change(index,true),preview:index=>{preview=index;renderBoard();}});
    removeBoard=pointerBoard(surface,{cells:buttons,size:n,taps,onDrag:addDrag,beginDrag:()=>{dragStart=snapshot();},endDrag:finishDrag});
    undoButton=action('Undo',()=>undo());
    redoButton=action('Redo',()=>undo(true));
    const hint=action('Hint',()=>giveHint());
    const auto=action('Auto X',()=>{
      taps.cancel();state.settings.autoX=!state.settings.autoX;
      auto.setAttribute('aria-pressed',String(state.settings.autoX));save();renderBoard();
    },{'aria-pressed':String(state.settings.autoX)});
    const tools=node('div',{className:'qq-tools'},undoButton,redoButton,hint,auto,action('Pause',()=>go('pause')),action('Restart',restart));
    hintBox=node('div',{className:'qq-hint',attrs:{role:'status',hidden:true}});
    content.append(meta,rules,surface,tools,hintBox,text('Tap for X · Double-tap for a crown · Drag to mark','qq-caption qq-gesture-tip'));
    renderBoard();
  }
  function keyboard(event,index){
    const n=session.board.n, key=event.key;
    if(key===' '||key==='Enter'||key.toLowerCase()==='q'){
      event.preventDefault();if(event.repeat)return;
      taps.cancel();change(index,key!==' ');return;
    }
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))return;
    event.preventDefault();
    const x=colOf(index,n),y=rowOf(index,n);
    const next=key==='ArrowLeft'&&x>0?index-1:key==='ArrowRight'&&x<n-1?index+1:key==='ArrowUp'&&y>0?index-n:key==='ArrowDown'&&y<n-1?index+n:index;
    buttons[index].tabIndex=-1;buttons[next].tabIndex=0;buttons[next].focus({preventScroll:true});
  }
  function renderBoard(){
    if(!surface)return;
    const {n,regions,solution}=session.board;
    const queens=new Set(session.queens),marks=new Set(session.marks);
    for(const [i,el] of buttons.entries()){
      const queen=queens.has(i),manual=marks.has(i);
      const auto=!manual&&autoMark(i)&&!session.ignoredAuto?.includes(i);
      const bad=queen&&(session.queens.some(q=>conflicts(q,i,regions,n))||(state.settings.check&&!solution.includes(i)));
      const marker=queen?'queen':manual?'manual':auto?'auto':'empty';
      const pending=preview===i&&!queen;
      const display=pending?(manual||auto?'empty':'preview'):marker;
      const theme=state.settings.theme;
      const glyph=theme==='accessible'||theme==='contrast'?regionGlyph[regions[i]]:'';
      const signature=display+':'+state.settings.crown+':'+state.settings.mark+':'+glyph;
      if(el.dataset.icon!==signature){
        el.dataset.icon=signature;el.replaceChildren();
        if(glyph)el.append(node('span',{text:glyph,className:'qq-region-tag'}));
        if(display==='queen')el.append(markIcon('crown',state.settings.crown));
        else if(display!=='empty')el.append(markIcon('x',state.settings.mark));
      }
      el.dataset.mark=marker;
      el.dataset.shown=display;
      el.dataset.conflict=String(bad);
      el.dataset.hint=highlight?.cells?.includes(i)?'target':highlight?.focus?.includes(i)?'focus':'';
      el.setAttribute('aria-label',locate(i)+', region '+(regions[i]+1)+(queen?', queen':marker==='empty'?', empty':marker==='auto'?', automatic X':', X')+(bad?', conflict':''));
    }
    countLabel.textContent=queens.size+' / '+n;
    undoButton.disabled=!session.undo.length;
    redoButton.disabled=!session.redo.length;
    if(!highlight){hintBox.hidden=true;hintBox.replaceChildren();}
  }
  function giveHint(){
    taps.cancel();
    const {solution,n}=session.board;
    session.hints++;state.stats.hints++;
    const wrong=session.queens.filter(i=>!solution.includes(i));
    let message,forced;
    if(wrong.length){
      highlight={focus:wrong,cells:wrong};
      message='A crown at '+locate(wrong[0])+' blocks the solution. Try removing it with a double tap.';
    }else{
      const all=solveLogic(logic,session.queens).steps;
      const firstForced=all.findIndex(step=>step.type==='place');
      const step=all[Math.min(hintStep,firstForced<0?all.length-1:firstForced)];
      hintStep++;
      if(step?.type==='place'){
        forced=step.cells[0];highlight=step;
        message='Only '+locate(forced)+' is still possible in '+unitName(step.key,n)+'.';
      }else if(step?.type==='ruleout'){
        highlight=step;
        message='Every possible crown in '+unitName(step.key,n)+' conflicts with the outlined squares, so those squares can be ruled out.';
      }else if(step?.type==='subset'){
        highlight=step;
        message=step.keys.map(key=>unitName(key,n)).join(' and ')+' reserve the same '+step.keys.length+' '+['rows','columns','regions'][step.to]+'. Other crowns cannot use the outlined squares.';
      }else{
        highlight={cells:[],focus:[]};message='Look for a region with fewer available squares. Manual X marks are your notes and do not restrict hints.';
      }
      forced??=all.find(step=>step.type==='place')?.cells[0];
    }
    renderBoard();
    hintBox.hidden=false;
    hintBox.replaceChildren(text(message),...(forced!=null?[action('Reveal next crown',()=>{
      session.hints++;state.stats.hints++;
      change(forced,true);
      if(!session.done){highlight={cells:[forced],focus:[]};renderBoard();hintBox.replaceChildren(text('Crown placed at '+locate(forced)+'.'));}
    })]:[]));
    save();
  }
  function testWin(){
    if(session.done||session.queens.length!==session.board.n||!session.queens.every(q=>session.board.solution.includes(q)))return;
    updateClock();activeAt=null;
    finishPuzzle(state,session);
    if(state.resume===session.key)state.resume=null;
    audio.effect('win');go('win');
    if(state.settings.autoNext&&session.mode==='classic'){
      const mark=token;autoTimer=setTimeout(()=>{if(token===mark)nextGame();},1850);
    }
  }
  function nextGame(){
    if(session.mode==='classic')open('classic',session.level+1);
    else if(session.mode==='daily')go('daily');
    else void generate(session.mode,session.board.n,session.tier??1,session.showClock);
  }
  function winMenu(){
    header('Puzzle complete');
    const summary=node('div',{className:'qq-win'},node('div',{className:'qq-celebrate'},markIcon('crown',state.settings.crown)),
      node('h3',{text:session.mistakes||session.hints?'Nicely solved':'Perfect puzzle'}),
      text(timeText(session.elapsed)+' · '+session.mistakes+' mistakes · '+session.hints+' hints','qq-soft'),
      action(session.mode==='classic'?'Next level':session.mode==='daily'?'Daily challenges':'Another puzzle',nextGame,{class:'qq-primary'}));
    content.append(summary);
  }
  function pauseMenu(){
    header(sessionTitle(),'play');
    content.append(node('div',{className:'qq-continue'},text('Paused · '+timeText(session.elapsed)),
      action('Resume',()=>go('play'),{class:'qq-primary'}),action('Restart puzzle',restart),action('Main menu',()=>go('home'))));
  }
  function statistics(){
    header('Statistics');
    const s=state.stats,run=streaks(state.daily);
    const pairs=[['Puzzles completed',s.puzzles],['Highest completed level',Math.max(0,...Object.keys(state.completed).map(Number))],
      ['Total playtime',timeText(s.playMs)],['Average completion',s.puzzles?timeText(s.solvedMs/s.puzzles):'—'],
      ['Queens placed',s.queens],['Mistakes',s.mistakes],['Hints used',s.hints],['Perfect finishes',s.perfect],
      ['Current daily streak',run.current],['Longest daily streak',run.longest]];
    const cards=node('div',{className:'qq-menu-grid'});
    for(const [name,value] of pairs)cards.append(node('div',{className:'qq-stat'},node('strong',{text:value}),text(name,'qq-soft')));
    const lists=node('div',{className:'qq-stat-lists'});
    for(const [label,data] of [['Fastest by board size',Object.entries(s.fastest).map(([n,ms])=>[n+'×'+n,timeText(ms)])],
      ['Completed by difficulty',difficulties.map(name=>[name,s.byDifficulty[name]??0])],
      ['Time Challenge records',Object.entries(s.timed).map(([key,ms])=>[key,timeText(ms)])]]){
      const card=node('section',{className:'qq-stat-list'},node('h3',{text:label}));
      for(const [name,value] of data)card.append(node('div',{},node('span',{text:name}),node('strong',{text:value})));
      if(!data.length)card.append(text('No times yet.','qq-soft'));
      lists.append(card);
    }
    content.append(cards,lists);
  }
  function achievementMenu(){
    header('Achievements');
    const cards=node('div',{className:'qq-menu-grid'});
    for(const [name,detail,unlocked] of awards)cards.append(node('div',{className:'qq-stat',attrs:{'data-earned':String(unlocked(state))}},
      node('strong',{text:(unlocked(state)?'✓ ':'')+name}),text(detail,'qq-soft')));
    content.append(cards);
  }
  function settingsMenu(){
    header('Settings',backView);
    const form=node('div',{className:'qq-form'});
    for(const [id,label] of [['sound','Sound effects'],['music','Background music'],['haptics','Vibration (where supported)'],
      ['autoX','Auto X'],['check','Check mistakes against the solution'],['timer','Show timer'],['autoNext','Automatically advance'],['reduced','Reduced animations']]){
      const box=input(label,'checkbox');box.checked=state.settings[id];
      box.addEventListener('change',()=>{state.settings[id]=box.checked;audio.unlock();shell.dataset.reduced=String(state.settings.reduced);save();});
      form.append(node('label',{},label,box));
    }
    for(const [id,label,items] of [['theme','Theme',themes],['crown','Crown style',crowns],['mark','X style',marks]]){
      const options=select(label,items.map(([key,name,requires])=>[key,name+(requires>state.stats.puzzles?' · '+requires+' puzzles':'')]),state.settings[id]);
      for(const item of options.options)item.disabled=(items.find(([key])=>key===item.value)?.[2]??0)>state.stats.puzzles;
      options.addEventListener('change',()=>{state.settings[id]=options.value;shell.dataset.theme=state.settings.theme;save();});
      form.append(node('label',{},label,options));
    }
    form.append(action('Reset all progress',()=>confirmAction(shell,'Reset all KyQueens progress?',
      'Clears saved puzzles, statistics, records and settings from this browser.',()=>{
        state=initial();session=null;logic=null;highlight=null;hintStep=0;go('home');
      },'Reset progress'),{class:'qq-danger'}));
    content.append(form);
  }
  function helpMenu(){
    header('How to play',backView);
    const section=node('section',{className:'qq-help'},
      title('Place one crown in each row, column and coloured region'),
      text('Crowns cannot touch, even diagonally. Crowns farther apart on the same diagonal are allowed. X marks are optional.'),
      title('Tap or click'),
      text('Single tap a square to add or remove an X. Double-tap the same square to place or remove a crown. A single tap leaves a crown alone. Drag over empty squares to mark them in one move.'),
      text('Keyboard: arrows move the focus, Space marks an X, and Q or Enter toggles a crown.'),
      title('Find your first crown'),
      text('Start with a region with just one possible square. A crown rules out its row, column and region, plus the eight neighbouring squares. Use Hint to see a deduction or reveal the next crown.'));
    content.append(section);
  }
  function pagehide(){taps?.flush();updateClock();save();}
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',pagehide);
  go('home',{focus:false});
  return ()=>{
    pagehide();clearBoard();clearTimeout(autoTimer);clearInterval(clockId);loading?.terminate();request++;
    document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pagehide);audio.close();
  };
}
