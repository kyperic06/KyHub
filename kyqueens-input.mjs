import {WIN_MS} from './kyqueens-model.mjs';

// Only a second completed pointer tap on the same square may create a queen.
export function createTapHandler({single,double,preview=()=>{},schedule=setTimeout,cancelTimer=clearTimeout,windowMs=WIN_MS}) {
  let pending=null;
  const take=()=>{
    if(!pending)return null;
    const entry=pending;
    pending=null;
    cancelTimer(entry.timer);
    preview(null);
    return entry;
  };
  function flush(){
    const entry=take();
    if(entry)single(entry.cell);
  }
  function tap(cell,at){
    if(pending && pending.cell===cell && at>=pending.at && at-pending.at<=windowMs){
      take();double(cell);return;
    }
    flush();
    const entry={cell,at};
    pending=entry;
    preview(cell);
    entry.timer=schedule(()=>{if(pending===entry)flush();},windowMs);
  }
  return {tap,flush,cancel:take};
}

export function pointerBoard(board,{cells,taps,onDrag,beginDrag,endDrag,size}) {
  let pointer=null;
  const target=event=>document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-square]');
  function squareAt(event){
    const item=target(event);
    return item&&board.contains(item)?Number(item.dataset.square):null;
  }
  function start(e){
    const el=e.target.closest('[data-square]');
    if(pointer||!el||e.button!==0)return;
    e.preventDefault();
    const start=Number(el.dataset.square);
    pointer={id:e.pointerId,start,x:e.clientX,y:e.clientY,last:start,drag:false};
    board.setPointerCapture(e.pointerId);
  }
  function extend(next){
    if(next==null)return;
    let from=pointer.last;pointer.last=next;
    const n=size, r0=Math.floor(from/n),c0=from%n,r1=Math.floor(next/n),c1=next%n;
    const steps=Math.max(1,Math.abs(r1-r0),Math.abs(c1-c0));
    for(let j=0;j<=steps;j++){
      const cell=(Math.round(r0+(r1-r0)*j/steps))*n+Math.round(c0+(c1-c0)*j/steps);
      onDrag(cell);
    }
  }
  function move(e){
    if(pointer?.id!==e.pointerId)return;
    const next=squareAt(e);
    const distance=Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y);
    if(!pointer.drag&&(distance>10||(next!=null&&next!==pointer.start&&distance>4))){
      pointer.drag=true;taps.flush();beginDrag();
    }
    if(pointer.drag)extend(next);
  }
  function finish(e,cancelled=false){
    if(pointer?.id!==e.pointerId)return;
    const drag=pointer.drag,initial=pointer.start;
    if(drag){
      if(!cancelled)extend(squareAt(e));
      pointer=null;endDrag();return;
    }
    pointer=null;
    if(!cancelled&&squareAt(e)===initial)taps.tap(initial,performance.now());
  }
  const up=e=>finish(e), stop=e=>finish(e,true);
  const context=e=>e.preventDefault();
  board.addEventListener('pointerdown',start);board.addEventListener('pointermove',move);
  board.addEventListener('pointerup',up);board.addEventListener('pointercancel',stop);
  board.addEventListener('lostpointercapture',stop);board.addEventListener('contextmenu',context);
  return ()=>{
    if(pointer){
      const id=pointer.id;pointer=null;
      if(board.hasPointerCapture(id))board.releasePointerCapture(id);
    }
    board.removeEventListener('pointerdown',start);board.removeEventListener('pointermove',move);
    board.removeEventListener('pointerup',up);board.removeEventListener('pointercancel',stop);
    board.removeEventListener('lostpointercapture',stop);board.removeEventListener('contextmenu',context);
  };
}

export function changedMark(snapshot,index,queen=false) {
  const queens=new Set(snapshot.queens),marks=new Set(snapshot.marks);
  if(queen){
    if(queens.has(index))queens.delete(index);
    else {queens.add(index);marks.delete(index);}
  }else if(!queens.has(index)){
    if(marks.has(index))marks.delete(index);
    else marks.add(index);
  }
  return {queens:[...queens],marks:[...marks]};
}
