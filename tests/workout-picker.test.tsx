// @vitest-environment jsdom
import React from 'react';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {createSession,defaults,dateKey,dayOffset,program,plannedPosition,withPlan,type Session} from '../src/model';
const fixture=vi.hoisted(()=>({store:{} as any}));
vi.mock('../src/store',()=>({useWorkoutStore:()=>fixture.store}));
import App from '../src/App';
beforeEach(()=>{
 vi.stubGlobal('scrollTo',vi.fn());HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 fixture.store={settings:{...defaults,onboarded:true,sequenceChosenAt:Date.now()},sessions:[],user:{uid:'test',displayName:'Tester'},ready:true,status:'Saved to Firebase',error:'',deviceConflicts:0,addSession:vi.fn(()=>true),saveSettings:vi.fn()};
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('starts the selected upper workout with its previous values, without changing settings during selection',()=>{
 const past=createSession({...defaults,position:1},[],new Date(dayOffset(dateKey(),-2)+'T12:00:00'));past.finishedAt=past.startedAt+3600000;past.exercises[0].sets[0].done=true;past.exercises[0].sets[0].segments[0]={weight:95,reps:7};fixture.store.sessions=[past];
 render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Choose workout',exact:true}));fireEvent.click(screen.getByRole('radio',{name:'Upper body 1',exact:true}));
 expect(fixture.store.addSession).not.toHaveBeenCalled();expect(fixture.store.saveSettings).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Start upper body 1',exact:true}));
 const s=fixture.store.addSession.mock.calls[0][0] as Session;expect(s.index).toBe(1);expect(s.name).toBe('Upper #1');expect(s.date).toBe(dateKey());expect(s.exercises[0].sets[0].segments[0]).toEqual({weight:95,reps:7});expect(s.exercises[0].sets[0].done).toBe(false);expect(fixture.store.sessions[0]).toEqual(past);
});
it('selects the correct lower workout and prescription from another program week',()=>{
 render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Choose workout',exact:true}));fireEvent.change(screen.getByRole('combobox',{name:'Program week'}),{target:{value:'2'}});fireEvent.click(screen.getByRole('radio',{name:'Lower body 2',exact:true}));fireEvent.click(screen.getByRole('button',{name:'Start lower body 2',exact:true}));
 const s=fixture.store.addSession.mock.calls[0][0] as Session;expect(s.index).toBe(14);expect(s.week).toBe(3);expect(s.exercises.map(e=>e.exercise)).toEqual(program[14].exercises);
});
it('cancels without starting or moving the program',()=>{
 render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Choose workout',exact:true}));expect(screen.getAllByRole('radio')).toHaveLength(6);fireEvent.click(screen.getByRole('radio',{name:'Upper body 3',exact:true}));fireEvent.click(screen.getByRole('button',{name:'Close',exact:true}));expect(fixture.store.addSession).not.toHaveBeenCalled();expect(fixture.store.saveSettings).not.toHaveBeenCalled();
});
it('keeps the picker open if starting is rejected and does not offer replacement of an active session',()=>{
 fixture.store.addSession.mockReturnValue(false);const {unmount}=render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Choose workout',exact:true}));fireEvent.click(screen.getByRole('button',{name:'Start lower body 1',exact:true}));expect(screen.getByRole('radiogroup',{name:'Workout'})).toBeTruthy();unmount();
 fixture.store.sessions=[createSession(defaults,[])];render(<App/>);expect(screen.queryByRole('button',{name:'Choose workout',exact:true})).toBeNull();expect(screen.getByRole('button',{name:'Pause',exact:true})).toBeTruthy();
});
it('plans tomorrow, previews it, and preselects the plan on the day',()=>{
 const today=dateKey(),tomorrow=dayOffset(today,1);
 const{unmount}=render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Next day'}));
 expect(screen.getByRole('heading',{name:'Suggested for tomorrow'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Choose workout',exact:true})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Plan workout'}));fireEvent.click(screen.getByRole('radio',{name:'Upper body 2',exact:true}));
 fireEvent.click(screen.getByRole('button',{name:'Plan upper body 2 for tomorrow'}));
 const saved=fixture.store.saveSettings.mock.calls[0][0];expect(saved.plans).toEqual({[tomorrow]:3});expect(saved.position).toBe(fixture.store.settings.position);expect(fixture.store.addSession).not.toHaveBeenCalled();
 unmount();fixture.store.settings=saved;render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Next day'}));
 expect(screen.getByText('Upper body 2, planned.')).toBeTruthy();expect(screen.getByRole('heading',{name:'Planned for tomorrow'})).toBeTruthy();
 expect(screen.getAllByText(program[3].exercises[0].name.replace('Eccentric-Accentuated ','')).length).toBeGreaterThan(0);
});
it('keeps plans per date and drops past ones',()=>{
 const settings=withPlan(withPlan({...defaults,plans:{'2026-01-01':2}},'2026-03-02',5,'2026-03-01'),'2026-03-03',1,'2026-03-01');
 expect(settings.plans).toEqual({'2026-03-02':5,'2026-03-03':1});expect(withPlan(settings,'2026-03-02',null,'2026-03-01').plans).toEqual({'2026-03-03':1});
 expect(plannedPosition(settings,[],'2026-03-02','2026-03-01')).toEqual({position:5,planned:true});
 expect(plannedPosition({...defaults,position:4},[],'2026-03-04','2026-03-01')).toEqual({position:4,planned:false});
 // With a session still open today, tomorrow suggests the one after it.
 const open=createSession({...defaults,position:2},[],new Date('2026-03-01T09:00:00'));
 expect(plannedPosition({...defaults,position:2},[open],'2026-03-02','2026-03-01')).toEqual({position:3,planned:false});
});
