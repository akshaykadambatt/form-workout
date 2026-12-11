import {describe,it,expect} from 'vitest';
import {applyLiveEdit,completeSession,createSession,defaults,type Session} from '../src/model';

function finishedWith(weight:number,date:Date):Session{
 const s=createSession(defaults,[],date);
 s.exercises[0].sets.forEach(x=>{x.segments=x.segments.map(v=>({...v,weight}));x.done=true;});
 return completeSession(s);
}

describe('exercise settings during a workout',()=>{
 it('adds sets to the workout in progress, prefilled from history',()=>{
  const past=finishedWith(60,new Date(2026,0,1));past.finishedAt=new Date(2026,0,1,20).getTime();
  const s=createSession(defaults,[past],new Date(2026,0,3));const e=s.exercises[0].exercise;
  const edit=applyLiveEdit(s,{...e,sets:e.sets+2},[past])!;
  const sets=edit.session.exercises[0].sets;
  expect(sets).toHaveLength(e.sets+2);expect(edit.session.exercises[0].exercise.sets).toBe(e.sets+2);
  expect(new Set(sets.map(x=>x.id)).size).toBe(sets.length);
  expect(sets[sets.length-1].segments[0].weight).toBe(60);expect(sets[sets.length-1].done).toBe(false);
  expect(edit.removed).toEqual([]);
 });
 it('removes unfinished sets from the end but never a completed one',()=>{
  const s=createSession(defaults,[],new Date(2026,0,3)),e=s.exercises[0].exercise;
  s.exercises[0].sets[0].segments[0].weight=40;s.exercises[0].sets[0].done=true;
  const edit=applyLiveEdit(s,{...e,sets:0},[])!;
  expect(edit.session.exercises[0].sets.map(x=>x.id)).toEqual([s.exercises[0].sets[0].id]);
  expect([...edit.removed].sort()).toEqual(s.exercises[0].sets.slice(1).map(x=>x.id).sort());
 });
 it('applies a new rep target, step and notes immediately and keeps edited sets',()=>{
  const s=createSession(defaults,[],new Date(2026,0,3)),e=s.exercises[0].exercise;
  s.exercises[0].sets[1]={...s.exercises[0].sets[1],autofillEligible:false,segments:[{weight:52.5,reps:7}]};
  const edit=applyLiveEdit(s,{...e,reps:'12',step:1,note:'Slow down'},[])!,entry=edit.session.exercises[0];
  expect(entry.exercise).toMatchObject({reps:'12',step:1,note:'Slow down',id:e.id});
  expect(entry.sets[0].segments).toEqual([{weight:null,reps:12}]);
  expect(entry.sets[1].segments).toEqual([{weight:52.5,reps:7}]);
 });
 it('clears edited weights when the unit changes, but leaves completed sets alone',()=>{
  const s=createSession(defaults,[],new Date(2026,0,3)),e=s.exercises[0].exercise;
  s.exercises[0].sets[0]={...s.exercises[0].sets[0],done:true,segments:[{weight:100,reps:8}]};
  s.exercises[0].sets[1]={...s.exercises[0].sets[1],autofillEligible:false,segments:[{weight:100,reps:8}]};
  const entry=applyLiveEdit(s,{...e,unit:e.unit==='kg'?'lb':'kg'},[])!.session.exercises[0];
  expect(entry.sets[0].segments[0].weight).toBe(100);expect(entry.sets[1].segments[0].weight).toBeNull();
 });
 it('leaves finished workouts and other exercises untouched',()=>{
  const s=createSession(defaults,[],new Date(2026,0,3)),e=s.exercises[0].exercise;
  expect(applyLiveEdit(completeSession(s),{...e,sets:9},[])).toBeNull();
  expect(applyLiveEdit(s,{...e,id:'not-in-this-workout'},[])).toBeNull();
  const edit=applyLiveEdit(s,{...e,sets:1},[])!;expect(edit.session.exercises.slice(1)).toEqual(s.exercises.slice(1));
 });
});
