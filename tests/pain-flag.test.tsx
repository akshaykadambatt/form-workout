// @vitest-environment jsdom
import React from 'react';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {completeSession,createSession,defaults,isFlagged,program,withPainFlag} from '../src/model';
const fixture=vi.hoisted(()=>({store:{} as any}));
vi.mock('../src/store',()=>({useWorkoutStore:()=>fixture.store}));
import App from '../src/App';
const squat=program[0].exercises[0];
beforeEach(()=>{
 vi.stubGlobal('scrollTo',vi.fn());HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 fixture.store={settings:{...defaults,onboarded:true,sequenceChosenAt:Date.now()},sessions:[createSession(defaults,[])],user:{uid:'test',displayName:'Tester'},ready:true,status:'Saved to Firebase',error:'',deviceConflicts:0,saveSettings:vi.fn(),updateLiveExercise:vi.fn(()=>true)};
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const openSettings=()=>fireEvent.click(screen.getByRole('button',{name:/± 5 lb/}));
const save=()=>fireEvent.click(screen.getByRole('button',{name:/Save settings/}));
const toggle=()=>screen.getByRole('checkbox',{name:/Causes pain/}) as HTMLInputElement;

describe('pain flags',()=>{
 it('belongs to the movement, so a swapped-in exercise is judged on its own',()=>{
  const s=withPainFlag(defaults,squat,true);
  expect(isFlagged(squat,s)).toBe(true);expect(isFlagged({...squat,referenceId:'front-squat'},s)).toBe(false);
  expect(withPainFlag(s,squat,false).painFlags).toEqual({});expect(defaults.painFlags).toBeUndefined();
 });
 it('saves only the flag, leaving targets and sets alone',()=>{
  render(<App/>);expect(document.querySelector('.exercise-card.flagged')).toBeNull();
  openSettings();expect(toggle().checked).toBe(false);fireEvent.click(toggle());save();
  const saved=fixture.store.saveSettings.mock.calls[0][0];
  expect(saved.painFlags).toEqual({[squat.id]:true});expect(saved.overrides).toEqual({});expect(fixture.store.updateLiveExercise).not.toHaveBeenCalled();
 });
 it('marks the card and routine row, and can be turned off from the card',()=>{
  fixture.store.settings=withPainFlag(fixture.store.settings,squat,true);render(<App/>);
  expect(document.querySelectorAll('.exercise-card.flagged')).toHaveLength(1);expect(screen.getByText('Pain · skip for now')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Exercise settings'}));expect(toggle().checked).toBe(true);fireEvent.click(toggle());save();
  expect(fixture.store.saveSettings.mock.calls[0][0].painFlags).toEqual({});
  fireEvent.click(screen.getAllByRole('button',{name:'Routine'})[0]);expect(document.querySelectorAll('.routine-exercise.flagged').length).toBeGreaterThan(0);
 });
 it('saves a flag together with other changes, and nothing when nothing changed',()=>{
  render(<App/>);openSettings();save();expect(fixture.store.saveSettings).not.toHaveBeenCalled();
  openSettings();fireEvent.click(toggle());fireEvent.change(screen.getByLabelText('Sets'),{target:{value:'2'}});save();
  const saved=fixture.store.saveSettings.mock.calls[0][0];expect(saved.painFlags).toEqual({[squat.id]:true});expect(saved.overrides[squat.id].sets).toBe(2);expect(fixture.store.updateLiveExercise).toHaveBeenCalledOnce();
 });
 it('does not mark finished workouts',()=>{
  const s=createSession(defaults,[]);s.exercises[0].sets[0].done=true;
  fixture.store.sessions=[completeSession(s)];fixture.store.settings=withPainFlag(fixture.store.settings,squat,true);
  render(<App/>);expect(document.querySelector('.exercise-card.flagged')).toBeNull();
 });
});
