const phrases={
  click:[[520,.075,'sine']],jump:[[385,.085,'triangle',585]],
  fall:[[230,.15,'triangle',92]],finish:[[523,.14,'sine'],[659,.14,'sine'],[784,.30,'triangle']],
  star:[[820,.12,'sine',1240]],crumble:[[140,.10,'triangle',65]],
};
const sequence=[146.83,220,293.66,329.63,130.81,196,261.63,329.63,110,164.81,220,261.63,130.81,196,261.63,293.66];

export function createAudio(settings) {
  let audio,root,music,fx,next=0,note=0;
  function unlock() {
    const Audio=window.AudioContext??window.webkitAudioContext;
    if(!Audio)return;
    try {
      if(!audio) {
        audio=new Audio();
        root=audio.createGain();music=audio.createGain();fx=audio.createGain();
        music.connect(root);fx.connect(root);root.connect(audio.destination);
      }
      if(audio.state==='suspended')void audio.resume().catch(()=>{});
      update();
    } catch { /* silent fallback */ }
  }
  function update() {
    if(!root)return;
    const p=settings(),t=audio.currentTime;
    root.gain.setTargetAtTime(p.mute?0:p.master/100,t,.018);
    music.gain.setTargetAtTime(p.music/100,t,.018);
    fx.gain.setTargetAtTime(p.effects/100,t,.018);
  }
  function tone(frequency,at,duration,type,bus,volume,end) {
    const o=audio.createOscillator(),e=audio.createGain();
    o.type=type;o.frequency.setValueAtTime(frequency,at);
    if(end)o.frequency.exponentialRampToValueAtTime(end,at+duration*.93);
    e.gain.setValueAtTime(.0001,at);
    e.gain.exponentialRampToValueAtTime(volume,at+.015);
    e.gain.exponentialRampToValueAtTime(.0001,at+duration);
    o.connect(e);e.connect(bus);o.start(at);o.stop(at+duration+.01);
  }
  function effect(kind) {
    if(audio?.state!=='running')return;
    let at=audio.currentTime+.014;
    for(const [freq,length,type,end] of phrases[kind]??[]) {
      tone(freq,at,length,type,fx,.16,end);at+=length*.57;
    }
  }
  function tick(play) {
    if(audio?.state!=='running')return;
    if(!play || settings().mute || !settings().music){next=0;return;}
    if(next<audio.currentTime)next=audio.currentTime+.025;
    if(next>audio.currentTime+.14)return;
    const freq=sequence[note++%sequence.length];
    tone(freq,next,.40,'sine',music,.12);
    if(note%4===1)tone(freq/2,next,.93,'triangle',music,.08);
    next+=.30;
  }
  function stop(){if(audio && audio.state!=='closed')void audio.close().catch(()=>{});}
  return {unlock,update,effect,tick,stop};
}
