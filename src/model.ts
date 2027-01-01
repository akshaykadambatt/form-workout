import source from './program.json';
export type Exercise = typeof source[number]['exercises'][number] & {referenceId?:string};
export type Template = typeof source[number];
export const program:Template[]=source;
export type Segment={weight:number|null;reps:number|null};
export type SetLog={id:string;segments:Segment[];done:boolean;skipped:boolean;autofillEligible?:boolean};
export type ExerciseLog={exercise:Exercise;sets:SetLog[]};
export type Session={id:string;index:number;cycle:number;week:number;name:string;kind:string;date:string;startedAt:number;finishedAt:number|null;exercises:ExerciseLog[];status?:'active'|'paused'|'completed';resumedAt?:number;deletedAt?:number|null;label?:string;timeZone?:string};
// plans: workouts chosen ahead of time, as program positions keyed by date.
// painFlags: movements to avoid for now, keyed by movement. Kept apart from
// overrides, which hold edits to an exercise's own settings.
export type Settings={position:number;cycle:number;overrides:Record<string,Partial<Exercise>>;orders?:Record<string,string[]>;onboarded:boolean;theme?:string;sequenceChosenAt?:number;plans?:Record<string,number>;painFlags?:Record<string,true>};
export const defaults:Settings={position:0,cycle:1,overrides:{},onboarded:false};
export const dateKey=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export function targets(e:Exercise):Array<number|null>{if(e.timed)return[30];return e.reps.split('/').map(s=>s.toUpperCase().includes('AMRAP')?null:Number(s.split('-')[0])||null);}
// Overrides hold only the fields you changed, so everything else keeps
// following the program from week to week.
const programRows=new Map(program.flatMap(t=>t.exercises).map(e=>[`${e.id}:${e.sourceRow}`,e as Exercise]));
const swapFields=['name','referenceId','note','mode','timed','convention','step'] as const;
type Fields=Record<string,unknown>;
const isSwapped=(id:string,o:Partial<Exercise>)=>!!o.referenceId&&o.referenceId!==id;
// Older versions saved the whole exercise, which froze one week's targets for
// every week. Those still name the program row they came from, so what matches
// that row was never edited. A swapped-in movement keeps all its own details.
export function ownSettings(id:string,o:Partial<Exercise>={}):Partial<Exercise>{
 const row=o.sourceRow===undefined?undefined:programRows.get(`${id}:${o.sourceRow}`) as Fields|undefined;
 if(!row)return o;
 const swapped=isSwapped(id,o);
 return Object.fromEntries(Object.entries(o).filter(([k,v])=>!['id','sourceName','sourceRow'].includes(k)&&(swapped&&(swapFields as readonly string[]).includes(k)||v!==row[k]&&(swapped||k!=='referenceId'))));
}
// Saves what changed between opening and saving the settings dialog. Setting a
// field back to the program's value makes it follow the program again.
export function withExerciseEdit(s:Settings,before:Exercise,after:Exercise):{settings:Settings;changes:Partial<Exercise>}{
 const id=before.id,a=before as Fields,b=after as Fields,swapChanged=movementId(before)!==movementId(after);
 const keys=Object.keys(after).filter(k=>a[k]!==b[k]||swapChanged&&(swapFields as readonly string[]).includes(k));
 if(!keys.length)return{settings:s,changes:{}};
 const changes:Fields=Object.fromEntries(keys.map(k=>[k,b[k]])),own:Fields={...ownSettings(id,s.overrides[id]),...changes};
 const swapped=isSwapped(id,own),row=programRows.get(`${id}:${before.sourceRow}`) as Fields|undefined;
 const original=program.flatMap(t=>t.exercises).find(e=>e.id===id) as Fields|undefined;
 if(!swapped)delete own.referenceId;
 for(const k of keys){
  const swapField=(swapFields as readonly string[]).includes(k);
  if(!(swapped&&swapField)&&(own[k]===row?.[k]||swapChanged&&swapField&&own[k]===original?.[k]))delete own[k];
 }
 const{[id]:_,...overrides}=s.overrides;
 return{settings:{...s,overrides:Object.keys(own).length?{...overrides,[id]:own as Partial<Exercise>}:overrides},changes:changes as Partial<Exercise>};
}
export function effective(e:Exercise,s:Settings):Exercise{return{...e,...ownSettings(e.id,s.overrides[e.id]),id:e.id};}
export function ordered(t:Template,s:Settings):Exercise[]{const ids=s.orders?.[t.id];return t.exercises.map(e=>effective(e,s)).sort((a,b)=>ids?ids.indexOf(a.id)-ids.indexOf(b.id):0).filter(e=>e.sets>0);}
// A fresh set: the matching set from the last session with this exercise,
// else any usable set from it, else the program target.
function prefilledSet(e:Exercise,past:ExerciseLog[],i:number,id=`${e.id}-${i}`):SetLog{
 const usable=(s:SetLog|undefined)=>s?.done&&!s.skipped&&s.segments.length===targets(e).length&&validSet(s,e);
 const previous=past.map(x=>x.sets[i]).find(usable)||past.flatMap(x=>x.sets).find(usable);
 return{id,done:false,skipped:false,autofillEligible:true,segments:previous?previous.segments.map(v=>({...v})):targets(e).map(n=>({weight:e.mode==='bodyweight'?0:null,reps:n}))};
}
export function createSession(settings:Settings,history:Session[],now=new Date()):Session{
 const template=program[settings.position];
 return{id:`session-${crypto.randomUUID()}`,index:settings.position,cycle:settings.cycle,week:template.week,name:template.name,kind:template.kind,date:dateKey(now),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,status:'active',startedAt:now.getTime(),finishedAt:null,exercises:ordered(template,settings).map(raw=>{
  const e=effective(raw,settings);
  const past=previousExercises(e,history,now.getTime());
  return{exercise:e,sets:Array.from({length:e.sets},(_,i)=>prefilledSet(e,past,i))};
 })};
}
export type LiveEdit={session:Session;exerciseIndex:number;removed:string[]};
// Applies exercise settings to a workout in progress, as if it had been
// started with them. Completed and skipped sets are never touched. Sets you
// edited keep their numbers unless the exercise, unit or load type changed.
// Untouched sets are refilled from your history for the new settings. Extra
// sets are added at the end; removed sets come off the end, unfinished only.
export function applyLiveEdit(session:Session,edited:Exercise,history:Session[]):LiveEdit|null{
 const exerciseIndex=session.exercises.findIndex(x=>x.exercise.id===edited.id);
 if(exerciseIndex<0||session.finishedAt||session.deletedAt)return null;
 const entry=session.exercises[exerciseIndex],before=entry.exercise,e:Exercise={...before,...edited,id:before.id};
 const changedKind=!sameExercise(before,e)||targets(before).length!==targets(e).length;
 const past=previousExercises(e,history.filter(s=>s.id!==session.id),session.startedAt);
 const kept=entry.sets.map((s,i)=>s.done||s.skipped||(!s.autofillEligible&&!changedKind)?s:prefilledSet(e,past,i,s.id));
 const wanted=Math.max(0,Math.min(12,Math.floor(e.sets)||0)),removed:string[]=[];
 while(kept.length>wanted&&!kept[kept.length-1].done&&!kept[kept.length-1].skipped)removed.push(kept.pop()!.id);
 const taken=new Set(session.exercises.flatMap(x=>x.sets.map(s=>s.id)));
 for(let i=kept.length;i<wanted;i++){
  let id=`${e.id}-${i}`;for(let n=2;taken.has(id);n++)id=`${e.id}-${i}-${n}`;
  taken.add(id);kept.push(prefilledSet(e,past,i,id));
 }
 return{exerciseIndex,removed,session:{...session,exercises:session.exercises.map((x,i)=>i===exerciseIndex?{exercise:e,sets:kept}:x)}};
}
export function completeSession(s:Session):Session{return{...s,status:'completed',finishedAt:Date.now(),exercises:s.exercises.map(e=>({...e,sets:e.sets.map(x=>({...x,skipped:!x.done}))}))};}
export function nextPosition(s:Session):Pick<Settings,'position'|'cycle'>{return{position:(s.index+1)%program.length,cycle:s.cycle+(s.index===program.length-1?1:0)};}
export function progress(s:Session|null){const sets=s?.exercises.flatMap(e=>e.sets)||[];return{done:sets.filter(s=>s.done).length,total:sets.length};}
export function validSet(s:SetLog,e:Exercise){return s.segments.length>0&&s.segments.every(x=>x.reps!==null&&x.reps>=0&&Number.isInteger(x.reps)&&(e.mode==='band'||(x.weight!==null&&Number.isFinite(x.weight)&&x.weight>=0)));}
export function effortText(s:string){const n=Number(s);return !Number.isNaN(n)&&n>0&&n<1?`${Math.round(n*100)}% 1RM`:`RPE ${s}`;}

export function sameExercise(a:Exercise,b:Exercise){
 return a.id===b.id&&a.name===b.name&&(a.referenceId||a.id)===(b.referenceId||b.id)&&a.unit===b.unit&&a.mode===b.mode&&a.convention===b.convention&&a.timed===b.timed;
}
export function previousExercises(e:Exercise,history:Session[],before=Infinity){
 return history.filter(s=>!s.deletedAt&&s.finishedAt&&s.finishedAt<=before).sort((a,b)=>b.finishedAt!-a.finishedAt!).flatMap(s=>s.exercises).filter(x=>sameExercise(x.exercise,e));
}
export type ProgressionSuggestion={exerciseIndex:number;name:string;unit:string;sets:{setIndex:number;before:SetLog;after:SetLog}[]};
// A conservative application of the AHA's 2-for-2 guideline. Program changes
// reset eligibility; percentage prescriptions and advanced sets stay manual.
export function progressionSuggestions(session:Session|null,history:Session[]):ProgressionSuggestion[]{
 if(!session||session.finishedAt||session.deletedAt)return[];
 return session.exercises.flatMap((entry,exerciseIndex)=>{
  const e=entry.exercise,range=/^(\d+)(?:\s*-\s*(\d+))?$/.exec(e.reps.trim());
  if(e.mode!=='weight'||e.timed||!range||!Number.isFinite(e.step)||e.step<=0||Number(e.effort)<1)return[];
  const low=Number(range[1]),high=Number(range[2]||range[1]);
  if(low<=0||high<low)return[];
  // Consecutive occurrences of this workout, including failures/skips: do not
  // cherry-pick two successful sessions from older history.
  const recent=history.filter(s=>!s.deletedAt&&s.id!==session.id&&s.name===session.name&&s.finishedAt&&s.finishedAt<=session.startedAt).sort((a,b)=>b.finishedAt!-a.finishedAt!).slice(0,2);
  if(recent.length!==2)return[];
  const previous=recent.map(s=>s.exercises.find(x=>sameExercise(x.exercise,e)));
  if(previous.some(x=>!x||x.exercise.reps!==e.reps||x.exercise.sets!==e.sets||x.exercise.effort!==e.effort||x.exercise.note!==e.note||x.sets.length!==e.sets||x.sets.some(s=>!s.done||s.skipped||s.segments.length!==1||!validSet(s,e)||s.segments[0].reps!<high+2)))return[];
  const latest=previous[0]!,older=previous[1]!;
  if(latest.sets.some((s,i)=>s.segments[0].weight!==older.sets[i].segments[0].weight))return[];
  const sets=entry.sets.flatMap((s,setIndex)=>{
   const last=latest.sets[setIndex]?.segments[0],weight=last?.weight;
   if(!s.autofillEligible||s.done||s.skipped||s.segments.length!==1||!weight||!Number.isFinite(weight)||e.step/weight>.1||s.segments[0].weight!==weight||s.segments[0].reps!==last.reps)return[];
   return[{setIndex,before:s,after:{...s,autofillEligible:false,segments:[{weight:Math.round((weight+e.step)*100)/100,reps:low}]}}];
  });
  return sets.length?[{exerciseIndex,name:e.name,unit:e.unit,sets}]:[];
 });
}
export function canApplySuggestion(current:SetLog,expected:SetLog){
 return !!current.autofillEligible&&!current.done&&!current.skipped&&JSON.stringify(current)===JSON.stringify(expected);
}

export const sessionLabel=(s:Session)=>s.label?.trim()||s.name.replace(' #',' body ');
export function activeSession(sessions:Session[]):Session|null{
 const latestFinish=Math.max(0,...sessions.filter(s=>s.finishedAt).map(s=>s.finishedAt!));
 return sessions.filter(s=>!s.deletedAt&&!s.finishedAt&&s.status!=='paused'&&Math.max(s.startedAt,s.resumedAt||0)>latestFinish).sort((a,b)=>Math.max(b.startedAt,b.resumedAt||0)-Math.max(a.startedAt,a.resumedAt||0))[0]||null;
}
export function sessionState(s:Session,sessions:Session[]){return s.deletedAt?'Deleted':s.finishedAt?'Completed':activeSession(sessions)?.id===s.id?'In progress':'Paused';}
export function sequenceSettings(settings:Settings,sessions:Session[]):Settings{
 const latest=sessions.filter(s=>s.finishedAt).sort((a,b)=>b.finishedAt!-a.finishedAt!)[0];
 if(!latest||(settings.sequenceChosenAt||0)>=latest.finishedAt!)return settings;
 const next=nextPosition(latest);
 return{...settings,...next,onboarded:true};
}
// A swapped-in movement has its own flag; the one it replaced keeps its own.
export const movementId=(e:Exercise)=>e.referenceId||e.id;
export const isFlagged=(e:Exercise,s:Settings)=>!!s.painFlags?.[movementId(e)];
export function withPainFlag(s:Settings,e:Exercise,on:boolean):Settings{
 const{[movementId(e)]:_,...rest}=s.painFlags||{};
 return{...s,painFlags:on?{...rest,[movementId(e)]:true}:rest};
}
export function dayOffset(date:string,amount:number){const d=new Date(`${date}T12:00:00`);d.setDate(d.getDate()+amount);return dateKey(d);}
export function validDate(date:string){const d=new Date(`${date}T12:00:00`);return /^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(d.getTime())&&dateKey(d)===date;}
export function calendarDays(month:string){
 const first=new Date(`${month}-01T12:00:00`),start=new Date(first);start.setDate(1-(first.getDay()+6)%7);
 const count=Math.ceil(((first.getDay()+6)%7+new Date(first.getFullYear(),first.getMonth()+1,0).getDate())/7)*7;
 return Array.from({length:count},(_,i)=>dayOffset(dateKey(start),i));
}
export function sessionOnDate(sessions:Session[],date:string){return sessions.filter(s=>!s.deletedAt&&s.date===date).sort((a,b)=>Number(!!b.finishedAt)-Number(!!a.finishedAt)||b.startedAt-a.startedAt)[0]||null;}

// The workout for a day: a plan made for it, else today's next workout, else
// for later days the one after any session still open today.
export function plannedPosition(settings:Settings,sessions:Session[],date:string,today=dateKey()):{position:number;planned:boolean}{
 const plan=settings.plans?.[date];
 if(typeof plan==='number'&&program[plan])return{position:plan,planned:true};
 const open=date>today?sessions.find(s=>s.date===today&&!s.deletedAt&&!s.finishedAt):undefined;
 return{position:open?nextPosition(open).position:settings.position,planned:false};
}
// Sets or clears a plan; plans for days already past are dropped.
export function withPlan(settings:Settings,date:string,position:number|null,today=dateKey()):Settings{
 const plans=Object.fromEntries(Object.entries(settings.plans||{}).filter(([d])=>d>=today&&d!==date));
 if(position!==null)plans[date]=position;
 return{...settings,plans};
}
