import {useState} from 'react';
import {TrendingUp} from 'lucide-react';
import type {Session} from './model';
import type {NutritionStore} from './nutrition-store';
import {allExercises,bodyMetricLabels,bodySeries,bodyUnits,change,exerciseSeries,indexed,metricLabels,overallProgress,recentWindow,trainedExercises,weeklyVolume,type Overall,type BodyMetric,type Metric,type Point,type Series} from './progress';
import './progress.css';

const shownPoints=16;
const shortDate=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
const fmt=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const strip=(name:string)=>name.replace('Eccentric-Accentuated/Constant-Tension ','').replace('Eccentric-Accentuated ','').replace('Constant-Tension ','').replace('Unilateral Eccentric-Overloaded ','').replace('Eccentric-Overloaded ','');

// A small line chart: the most recent points, first and last dates, low and high values.
export function TrendChart({points,unit,label}:{points:Point[];unit:string;label:string}){
 const shown=points.slice(-shownPoints),width=320,height=96,pad=6;
 const values=shown.map(p=>p.value),low=Math.min(...values),high=Math.max(...values),span=high-low||1;
 const x=(i:number)=>shown.length===1?width/2:pad+i*(width-pad*2)/(shown.length-1),y=(v:number)=>height-pad-(v-low)/span*(height-pad*2);
 const line=shown.map((p,i)=>`${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
 const summary=`${label}: ${shown.map(p=>`${shortDate(p.date)} ${fmt(p.value)} ${unit}`).join(', ')}`;
 return <div className="trend-chart"><div className="trend-scale" aria-hidden="true"><span>{fmt(high)}</span><span>{fmt(low)}</span></div><div className="trend-plot"><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={summary}><polygon className="trend-area" points={`${x(0).toFixed(1)},${height} ${line} ${x(shown.length-1).toFixed(1)},${height}`}/><polyline className="trend-line" points={line} vectorEffect="non-scaling-stroke"/></svg>{shown.map((p,i)=><span key={p.date+i} className={`trend-dot ${i===shown.length-1?'last':''}`} style={{left:`${x(i)/width*100}%`,top:`${y(p.value)}px`}} title={`${shortDate(p.date)} · ${fmt(p.value)} ${unit}`}/>)}<div className="trend-dates" aria-hidden="true"><span>{shortDate(shown[0].date)}</span><span>{shown.length>1?shortDate(shown[shown.length-1].date):''}</span></div></div></div>;
}
function Headline({points,unit}:{points:Point[];unit:string}){
 const delta=change(points),last=points[points.length-1];
 return <p className="trend-headline"><strong>{fmt(last.value)} <small>{unit}</small></strong>{delta&&<span className={delta.amount>0?'up':delta.amount<0?'down':''}>{delta.amount>0?'+':''}{fmt(delta.amount)} {unit} ({delta.percent>0?'+':''}{delta.percent}%) since {shortDate(points[0].date)}</span>}</p>;
}

const signedPercent=(n:number)=>`${n>0?'+':''}${fmt(n)}%`;
// Several measures as coloured lines on one shared axis: percent change from
// each line's first point in view. The legend under the chart names each line
// with its latest value; tap an entry to hide or show that line. Hover or drag
// across the chart to read every line on one date.
export function MultiTrendChart({series,label}:{series:Series[];label:string}){
 const[hidden,setHidden]=useState<string[]>([]),[hover,setHover]=useState<string|null>(null);
 const lines=series.map(s=>({...s,index:indexed(s.points),color:`var(--series-${(s.color%5)+1})`})).filter(l=>l.index.length);
 if(!lines.length)return null;
 const visible=lines.filter(l=>!hidden.includes(l.key)),width=320,height=120,pad=8;
 const dates=[...new Set(lines.flatMap(l=>l.index.map(p=>p.date)))].sort(),time=(d:string)=>new Date(d+'T12:00:00').getTime();
 const t0=time(dates[0]),t1=time(dates[dates.length-1]);
 const values=[0,...visible.flatMap(l=>l.index.map(p=>p.value))],low=Math.min(...values),high=Math.max(...values),span=high-low||1;
 const x=(d:string)=>t1===t0?width/2:pad+(time(d)-t0)/(t1-t0)*(width-pad*2),y=(v:number)=>height-pad-(v-low)/span*(height-pad*2);
 const at=(l:typeof lines[number],date:string)=>{const i=l.index.findIndex(p=>p.date===date);return i<0?null:{value:l.points[l.points.length-l.index.length+i].value,percent:l.index[i].value};};
 function track(e:React.PointerEvent<HTMLDivElement>){
  const box=e.currentTarget.getBoundingClientRect(),target=t0+((e.clientX-box.left)/box.width*width-pad)/(width-pad*2)*(t1-t0);
  setHover(dates.reduce((best,d)=>Math.abs(time(d)-target)<Math.abs(time(best)-target)?d:best,dates[0]));
 }
 const toggle=(key:string)=>setHidden(h=>h.includes(key)?h.filter(k=>k!==key):visible.length>1?[...h,key]:h);
 const summary=`${label}. ${lines.map(l=>`${l.label}: ${l.points.map(p=>`${shortDate(p.date)} ${fmt(p.value)} ${l.unit}`).join(', ')}`).join('. ')}`;
 const hoverLeft=hover?x(hover)/width*100:0;
 return <div className="multi-trend">
  <div className="trend-chart"><div className="trend-scale multi" aria-hidden="true"><span>{signedPercent(high)}</span><span>{signedPercent(low)}</span></div>
   <div className="trend-plot multi" onPointerMove={track} onPointerDown={track} onPointerLeave={()=>setHover(null)}>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={summary}>
     <line className="trend-zero" x1={0} x2={width} y1={y(0)} y2={y(0)} vectorEffect="non-scaling-stroke"/>
     {hover&&<line className="trend-crosshair" x1={x(hover)} x2={x(hover)} y1={0} y2={height} vectorEffect="non-scaling-stroke"/>}
     {visible.map(l=><polyline key={l.key} className="multi-line" style={{stroke:l.color}} points={l.index.map(p=>`${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} vectorEffect="non-scaling-stroke"/>)}
    </svg>
    {visible.flatMap(l=>l.index.map((p,i)=>(i===l.index.length-1||l.index.length<=20||p.date===hover)?<span key={l.key+p.date} className={`trend-dot multi ${i===l.index.length-1||p.date===hover?'last':''}`} style={{left:`${x(p.date)/width*100}%`,top:`${y(p.value)}px`,borderColor:l.color,...(i===l.index.length-1||p.date===hover?{background:l.color}:{})}}/>:null))}
    {hover&&<div className={`trend-tooltip ${hoverLeft>55?'flip':''}`} style={{left:`${hoverLeft}%`}} role="status"><strong>{shortDate(hover)}</strong>{visible.map(l=>{const v=at(l,hover);return v&&<span key={l.key}><i style={{background:l.color}}/>{l.label} <b>{fmt(v.value)} {l.unit}</b> <small>{signedPercent(v.percent)}</small></span>;})}</div>}
    <div className="trend-dates" aria-hidden="true"><span>{shortDate(dates[0])}</span><span>{dates.length>1?shortDate(dates[dates.length-1]):''}</span></div>
   </div>
  </div>
  <ul className="trend-legend" aria-label="Lines on this chart">{lines.map(l=>{const last=l.points[l.points.length-1],delta=l.index[l.index.length-1].value,off=hidden.includes(l.key);return <li key={l.key}><button type="button" aria-pressed={!off} aria-label={`${l.label}: ${fmt(last.value)} ${l.unit}${l.index.length>1?`, ${signedPercent(delta)}`:''}`} className={off?'off':''} onClick={()=>toggle(l.key)}><i style={{background:l.color}} aria-hidden="true"/><span>{l.label}</span><strong>{fmt(last.value)} {l.unit}</strong>{l.index.length>1&&<small className={delta>0?'up':delta<0?'down':''}>{signedPercent(delta)}</small>}</button></li>;})}</ul>
  <p className="guide-reference">Each line shows percent change from its own first point since {shortDate(dates[0])}, so different units share one scale. Tap a name to hide or show its line.</p>
 </div>;
}
// Every metric of one exercise as its own line, oldest to newest session.
function exerciseLines(sessions:Session[],name:string,metrics:Metric[]):Series[]{
 return metrics.map((m,i)=>{const s=exerciseSeries(sessions,name,m);return{key:m,label:metricLabels[m],unit:s.unit,color:i,points:s.points.slice(-shownPoints)};});
}
const verdicts={up:['Growing','Your lifts are trending up. That is the signal for muscle gain.'],flat:['Holding steady','Your lifts are level. Add a rep or a small weight step where sets feel easy.'],down:['Slipping','Your lifts are trending down. Check sleep, food and missed sessions.']} as const;
const signed=(n:number)=>`${n>0?'+':''}${fmt(n)}`;
// The one-glance answer: an average across every exercise, with a verdict.
function OverallProgress({overall}:{overall:Overall}){
 const[open,setOpen]=useState(false),count=(t:string)=>overall.lifts.filter(l=>l.trend===t).length,[title,advice]=verdicts[overall.trend];
 return <div className="overall-progress"><p className={`overall-verdict ${overall.trend}`}><strong>{title}</strong><span>{signed(overall.percent)}% stronger on average since {shortDate(overall.since)}{overall.recent!==null&&`, ${signed(overall.recent)}% in the last 4 weeks`}</span></p>
  <p className="goal-note">{advice}</p>
  {overall.points.length>1&&<TrendChart points={overall.points} unit="%" label="Average progress across all exercises"/>}
  <button type="button" className="text-button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{count('up')} up · {count('flat')} level · {count('down')} down across {overall.lifts.length} exercises</button>
  {open&&<ul className="lift-list">{overall.lifts.map(l=><li key={l.name} className={l.trend}><span>{strip(l.name)}</span><strong>{signed(l.percent)}%</strong></li>)}</ul>}
  <p className="guide-reference">Each exercise is compared with its own first session (estimated one-rep max, or reps for bodyweight moves), then averaged. Muscle size is not measured directly: rising strength at 6-15 reps, with weight creeping up and waist steady, is the practical sign of growth.</p>
 </div>;
}
// The same closer look, for one exercise, inside its expanded card.
export function ExerciseTrend({sessions,name}:{sessions:Session[];name:string}){
 const probe=exerciseSeries(sessions,name,'reps'),metrics:Metric[]=probe.weighted?['e1rm','top','volume','reps']:['reps'];
 const lines=exerciseLines(sessions,name,metrics),points=lines[0].points;
 if(!points.length)return <p className="exercise-trend-empty">Your progress graph for this exercise appears after you finish a session with it.</p>;
 return <section className="exercise-trend" aria-label={`${strip(name)} progress`}><div className="progress-head"><span className="tiny">YOUR PROGRESS</span><TrendingUp size={16}/></div>
  {lines.length>1&&points.length>1?<MultiTrendChart series={lines} label={`${strip(name)} progress`}/>:<><Headline points={points} unit={lines[0].unit}/><TrendChart points={points} unit={lines[0].unit} label={`${strip(name)} ${metricLabels[metrics[0]].toLowerCase()}`}/></>}
  {points.length<2&&<p className="goal-note">One session so far. The trend appears after the next one.</p>}
 </section>;
}
// Training progress from finished sessions, shown above the Today hero.
export function ProgressCard({sessions}:{sessions:Session[]}){
 const exercises=trainedExercises(sessions);
 const[choice,setChoice]=useState<string|null>(null);
 // Default to the most-trained exercise that has a trend to show.
 const selected=choice??(exercises.find(e=>e.sessions>1)?.name||allExercises),overall=selected===allExercises;
 const probe=overall?null:exerciseSeries(sessions,selected,'reps'),metrics:Metric[]=probe?.weighted?['e1rm','top','volume','reps']:['reps'];
 const active=metrics[0],lines=overall?[]:exerciseLines(sessions,selected,metrics);
 const weekly=overall?weeklyVolume(sessions):null,overallScore=overallProgress(sessions);
 // The headline compares the same sessions the chart shows.
 const full=weekly?{points:weekly.points,unit:'kg a week'}:exerciseSeries(sessions,selected,active),series={...full,points:full.points.slice(-shownPoints)};
 if(!exercises.length)return <section className="progress-card" aria-label="Training progress"><div className="progress-head"><span className="tiny">YOUR PROGRESS</span><TrendingUp size={18}/></div><p className="goal-note">Finish a workout and your weights, reps and volume will be charted here.</p></section>;
 return <section className="progress-card" aria-label="Training progress"><div className="progress-head"><span className="tiny">YOUR PROGRESS</span><TrendingUp size={18}/></div>
  {overallScore?<OverallProgress overall={overallScore}/>:<p className="goal-note">Your overall progress score appears once you have repeated an exercise.</p>}
  <span className="tiny progress-detail">LOOK CLOSER</span>
  <label className="progress-select"><span className="sr-only">Exercise</span><select value={selected} onChange={e=>setChoice(e.target.value)}><option value={allExercises}>All exercises · weekly volume</option>{exercises.map(e=><option key={e.name} value={e.name}>{strip(e.name)} ({e.sessions})</option>)}</select></label>
  {lines.length>1&&series.points.length>1?<MultiTrendChart series={lines} label={`${strip(selected)} progress`}/>:series.points.length?<><Headline points={series.points} unit={series.unit}/><TrendChart points={series.points} unit={series.unit} label={`${overall?'Weekly volume':`${strip(selected)} ${metricLabels[active].toLowerCase()}`}`}/>{series.points.length<2&&<p className="goal-note">{overall?'One full week so far. The trend appears after the next one.':'One session so far. The trend appears after the next one.'}</p>}</>:<p className="goal-note">{overall?'Weekly totals appear once a full week of training is behind you.':'No completed sets with numbers for this yet.'}</p>}
  {weekly&&weekly.sessions>0&&<p className="goal-note">This week so far: {fmt(weekly.current)} kg over {weekly.sessions} {weekly.sessions===1?'session':'sessions'}. It joins the chart when the week ends.</p>}
  <p className="guide-reference">{overall?'Weight × reps over every completed set, added up per week (Monday to Sunday), in kg. Single sessions swing because upper and lower days differ, so compare weeks. A week with fewer sessions will read lower.':metrics.length>1?'Est. 1RM is your best set each session (Epley). Top weight is your heaviest completed set. Volume is weight × reps over the completed sets. Reps are your total completed reps.':'Total completed reps each session.'}</p>
 </section>;
}

// Weight, waist and intake trends, shown above the Food hero.
export function BodyTrendCard({nutrition,today}:{nutrition:NutritionStore;today:string}){
 const all=Object.keys(bodyMetricLabels) as BodyMetric[];
 const lines=recentWindow(all.map((m,i)=>({key:m,label:bodyMetricLabels[m],unit:bodyUnits[m],color:i,points:bodySeries(nutrition.body,nutrition.days,m,today)})),28).filter(l=>l.points.length);
 if(!lines.length)return null;
 const single=lines.length===1||lines.every(l=>l.points.length<2),first=lines[0],points=first.points.slice(-shownPoints);
 return <section className="progress-card" aria-label="Body and food trends"><div className="progress-head"><span className="tiny">YOUR TREND</span><TrendingUp size={18}/></div>
  {single?<><Headline points={points} unit={first.unit}/><TrendChart points={points} unit={first.unit} label={first.label}/>{points.length<2&&<p className="goal-note">One reading so far. The trend appears after the next one.</p>}</>:<MultiTrendChart series={lines} label="Body and food trends"/>}
 </section>;
}
