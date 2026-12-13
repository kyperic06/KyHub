export function queensSound(settings) {
  let ctx,master,next=0,phrase=0;
  const notes=[261.63,329.63,392,493.88,293.66,369.99,440,523.25,220,261.63,329.63,392,196,246.94,293.66,392];
  function unlock(){
    if(!settings().sound&&!settings().music)return;
    try{
      const Audio=window.AudioContext??window.webkitAudioContext;
      if(!Audio)return;
      if(!ctx){ctx=new Audio();master=ctx.createGain();master.gain.value=.42;master.connect(ctx.destination);}
      if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
    }catch{/* silent fallback */}
  }
  function tone(f,t,length,volume,type='sine'){
    const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.value=f;
    g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(volume,t+.018);
    g.gain.exponentialRampToValueAtTime(.001,t+length);o.connect(g);g.connect(master);o.start(t);o.stop(t+length+.015);
  }
  function effect(name) {
    const prefs=settings();
    if(prefs.haptics)navigator.vibrate?.(name==='win'?[20,38,35]:name==='conflict'?24:10);
    if(ctx?.state!=='running'||!prefs.sound)return;
    const map={x:[360],queen:[659,880],conflict:[195],win:[523,659,784,1047]};
    const at=ctx.currentTime;
    for(const [i,f] of (map[name]??[]).entries())tone(f,at+i*.085,name==='win'?.30:.11,.15,name==='x'?'triangle':'sine');
  }
  function tick(playing) {
    if(!playing||!settings().music||ctx?.state!=='running'){next=0;return;}
    if(next<ctx.currentTime)next=ctx.currentTime+.025;
    if(next>ctx.currentTime+.34)return;
    tone(notes[phrase++%notes.length],next,.68,.045);
    next+=.48;
  }
  return {unlock,effect,tick,close:()=>{if(ctx?.state!=='closed')void ctx?.close().catch(()=>{});}};
}
