import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
// A fake audio clock that records when each tone starts and which were stopped.
const audio={contexts:0,started:[] as {at:number;stopped:boolean}[]};
class FakeAudioContext{
 state='suspended';currentTime=100;destination={};onstatechange:null|(()=>void)=null;
 constructor(){audio.contexts++;}
 async resume(){if(this.state==='running')return;this.state='running';this.onstatechange?.();}
 async suspend(){this.state='suspended';this.onstatechange?.();}
 createGain(){return{gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
 createOscillator(){const tone={at:0,stopped:false};return{type:'',frequency:{value:0},connect(){},disconnect(){},start(at:number){tone.at=at;audio.started.push(tone);},stop(at?:number){if(at===undefined)tone.stopped=true;}};}
}
const live=()=>[...new Set(audio.started.filter(t=>!t.stopped).map(t=>Math.round((t.at-100)*100)/100))].sort((a,b)=>a-b);
let sound:typeof import('../src/rest-sound');
beforeEach(async()=>{vi.useFakeTimers();vi.setSystemTime(new Date(2026,11,31,18));audio.contexts=0;audio.started=[];vi.stubGlobal('AudioContext',FakeAudioContext);vi.resetModules();sound=await import('../src/rest-sound');});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('rest timer chimes',()=>{
 it('marks every full minute and then the end',()=>{
  expect(sound.restChimes(180000)).toEqual([{kind:'minute',before:120000},{kind:'minute',before:60000},{kind:'end',before:0}]);
  expect(sound.restChimes(60000)).toEqual([{kind:'end',before:0}]);
  // Resumed part-way: only what is still ahead.
  expect(sound.restChimes(90000)).toEqual([{kind:'minute',before:60000},{kind:'end',before:0}]);
  expect(sound.restChimes(0)).toEqual([]);
 });
 it('schedules all chimes ahead on the audio clock',async()=>{
  sound.startRestSounds(Date.now()+180000);await vi.advanceTimersByTimeAsync(0);
  const at=live();expect(at.slice(0,4)).toEqual([60,60.09,120,120.09]);expect(at[4]).toBe(180);
 });
 it('cancels when the rest is stopped early, but lets a finished rest ring out',async()=>{
  sound.startRestSounds(Date.now()+120000);await vi.advanceTimersByTimeAsync(0);sound.stopRestSounds();expect(live()).toEqual([]);
  sound.startRestSounds(Date.now()+60000);await vi.advanceTimersByTimeAsync(60000);sound.stopRestSounds();expect(live()[0]).toBe(60);
 });
 it('replaces the chimes when a rest is restarted, using one audio context',async()=>{
  sound.startRestSounds(Date.now()+180000);await vi.advanceTimersByTimeAsync(0);sound.startRestSounds(Date.now()+120000);await vi.advanceTimersByTimeAsync(0);
  expect(live().filter(t=>t%60===0)).toEqual([60,120]);expect(audio.contexts).toBe(1);
 });
 it('stays silent for a zero-minute rest or without audio support',()=>{
  sound.startRestSounds(Date.now());expect(audio.contexts).toBe(0);
  vi.stubGlobal('AudioContext',undefined);expect(()=>sound.startRestSounds(Date.now()+60000)).not.toThrow();
 });
});
