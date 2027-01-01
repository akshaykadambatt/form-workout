import {describe,it,expect} from 'vitest';
import {createSession,defaults,effective,ownSettings,program,withExerciseEdit,type Exercise,type Settings} from '../src/model';
// @ts-expect-error The MCP server is plain JavaScript.
import {programWorkout} from '../mcp/journal.mjs';
const id='back-squat',rows=program.flatMap(t=>t.exercises).filter(e=>e.id===id) as Exercise[];
const squat=rows[0],reps=(s:Settings)=>rows.map(e=>effective(e,s).reps);
const weekly=rows.map(e=>e.reps);
const other=program.flatMap(t=>t.exercises).find(e=>e.id!==id&&e.mode==='weight')! as Exercise;
// What the dialog used to store: the whole exercise, as seen that week.
const legacy=(change:Partial<Exercise>,from=squat):Settings=>({...defaults,overrides:{[id]:{...from,...change}}});

describe('exercise settings across weeks',()=>{
 it('saves only the edited field, so weekly targets keep changing',()=>{
  expect(new Set(weekly).size).toBeGreaterThan(1);
  const{settings,changes}=withExerciseEdit(defaults,squat,{...squat,step:2.5});
  expect(settings.overrides).toEqual({[id]:{step:2.5}});expect(changes).toEqual({step:2.5});
  expect(reps(settings)).toEqual(weekly);expect(rows.every(e=>effective(e,settings).step===2.5)).toBe(true);
 });
 it('applies an edited target to every week, and follows the program again when set back',()=>{
  const{settings}=withExerciseEdit(defaults,squat,{...squat,reps:'12'});expect(new Set(reps(settings))).toEqual(new Set(['12']));
  const opened=effective(rows[1],settings);expect(withExerciseEdit(settings,opened,{...opened,reps:rows[1].reps}).settings.overrides).toEqual({});
 });
 it('restores targets that were already locked, keeping real edits',()=>{
  const s=legacy({step:2.5,unit:'kg'},rows[2]);
  expect(ownSettings(id,s.overrides[id])).toEqual({step:2.5,unit:'kg'});expect(reps(s)).toEqual(weekly);
  expect(rows.map(e=>effective(e,s).effort)).toEqual(rows.map(e=>e.effort));
  expect(new Set(reps(legacy({reps:'12'})))).toEqual(new Set(['12']));
  // The next save stores the repaired form.
  const opened=effective(rows[3],s);expect(withExerciseEdit(s,opened,{...opened,sets:2}).settings.overrides[id]).toEqual({step:2.5,unit:'kg',sets:2});
 });
 it('restores every exercise in the program from an untouched locked copy',()=>{
  const s:Settings={...defaults,overrides:Object.fromEntries(program.flatMap(t=>t.exercises).map(e=>[e.id,{...e}]))};
  for(const t of program)for(const e of t.exercises)expect(effective(e,s)).toEqual(e);
 });
 it('keeps a swapped movement in every week, and swapping back clears it',()=>{
  const swap={name:other.name,referenceId:other.id,note:other.note,mode:other.mode,timed:other.timed,convention:other.convention,step:other.step};
  const{settings}=withExerciseEdit(defaults,squat,{...squat,...swap});
  for(const s of[settings,legacy(swap)]){expect(rows.every(e=>{const x=effective(e,s);return x.name===other.name&&x.referenceId===other.id&&x.note===other.note&&x.id===id;})).toBe(true);expect(reps(s)).toEqual(weekly);}
  const opened=effective(squat,settings);
  const back=withExerciseEdit(settings,opened,{...opened,name:squat.name,referenceId:id,note:squat.note,mode:squat.mode,timed:squat.timed,convention:squat.convention,step:squat.step});
  expect(back.settings.overrides).toEqual({});expect(back.changes.name).toBe(squat.name);
 });
 it('changes nothing when nothing was edited',()=>{expect(withExerciseEdit(defaults,squat,{...squat})).toEqual({settings:defaults,changes:{}});});
 it('gives new workouts and the MCP server the same targets',()=>{
  const s=legacy({step:2.5});
  program.forEach((t,position)=>{
   const app=createSession({...s,position},[]).exercises.map(x=>`${x.exercise.sets} × ${x.exercise.reps}${x.exercise.timed?' sec':''}`);
   expect(programWorkout(position,s).exercises.map((e:{target:string})=>e.target)).toEqual(app);
  });
 });
});
