// Rest timer chimes, synthesised so there is nothing to download. Every sound
// is scheduled ahead on the audio clock: browsers slow down page timers when
// the app is in the background, but scheduled audio keeps its time.
type Chime='minute'|'end';
type Note={frequency:number;at:number;length:number;level:number};
const notes:Record<Chime,Note[]>={
 // One soft two-tone tap.
 minute:[{frequency:880,at:0,length:.35,level:.55},{frequency:1174.66,at:.09,length:.5,level:.55}],
 // A brighter rising arpeggio that rings out, played twice.
 end:[0,.75].flatMap(start=>[[783.99,0,.45],[987.77,.12,.45],[1174.66,.24,.5],[1567.98,.36,1.1]].map(([frequency,at,length])=>({frequency,at:start+at,length,level:.68}))),
};
export function playChime(ctx:BaseAudioContext,kind:Chime,when:number):OscillatorNode[]{
 return notes[kind].flatMap(n=>[[1,1],[2,.22]].map(([multiple,share])=>{
  const osc=ctx.createOscillator(),gain=ctx.createGain(),start=when+n.at;
  osc.type='sine';osc.frequency.value=n.frequency*multiple;
  gain.gain.setValueAtTime(0,start);
  gain.gain.linearRampToValueAtTime(n.level*share,start+.008);
  gain.gain.exponentialRampToValueAtTime(.0001,start+n.length);
  osc.connect(gain);gain.connect(ctx.destination);osc.start(start);osc.stop(start+n.length+.02);
  return osc;
 }));
}
// Milliseconds before the end at which each chime plays: every full minute, then zero.
export function restChimes(remainingMs:number):{kind:Chime;before:number}[]{
 if(remainingMs<=0)return[];
 const minutes=Math.ceil(remainingMs/60000)-1;
 return[...Array.from({length:minutes},(_,i)=>({kind:'minute' as const,before:(minutes-i)*60000})),{kind:'end',before:0}];
}

let ctx:AudioContext|null=null,endAt=0,queued:OscillatorNode[]=[];
function clear(){queued.forEach(o=>{try{o.stop();o.disconnect();}catch{/* Already finished. */}});queued=[];}
// Always works from the wall clock, so chimes missed while audio was paused
// (a phone call, say) are dropped rather than played late.
function schedule(){
 clear();
 if(!ctx||ctx.state!=='running')return;
 const remaining=endAt-Date.now(),now=ctx.currentTime;
 queued=restChimes(remaining).flatMap(c=>playChime(ctx!,c.kind,now+(remaining-c.before)/1000));
 // Let the audio hardware sleep once the last note ends or the rest is cancelled.
 const last=queued[queued.length-1];
 if(last)last.onended=()=>{if(Date.now()>=endAt)void ctx?.suspend().catch(()=>{});};
}
// Call from a tap: browsers only allow sound that a tap started.
export function startRestSounds(end:number){
 endAt=end;clear();
 if(typeof AudioContext==='undefined'||end<=Date.now())return;
 try{
  if(!ctx){ctx=new AudioContext();ctx.onstatechange=schedule;}
  if(ctx.state==='running')schedule();
  // Also resumes when a suspend from the previous rest is still under way.
  void ctx.resume().catch(()=>{});
 }catch{/* No audio device: the timer still works silently. */}
}
// Cancels chimes for a rest that was stopped early; a finished rest rings out.
export function stopRestSounds(){if(Date.now()<endAt){endAt=0;clear();}}
