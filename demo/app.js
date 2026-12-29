'use strict';
const $ = id => document.getElementById(id);
const online = document.body.dataset.planner === 'http';
const dynamic = document.body.dataset.dynamic === 'true';
const events = [];
const phases = {idle:'待选择', selected:'已选目标', loading:'计算中', ready:'预演完成',
  running:'回放中', stopped:'已取消', done:'回放结束'};
let scene = 0, objects, selected, plan, frame, topView = false, phase;
let revision = 0, expires, expiryTimer, scriptTimer, playback, pending;

function record(action, text, data={}) {
  const now = new Date();
  events.push({time:now.toISOString(), scene:scene+1, action, text, slot:selected, ...data});
  const row = document.createElement('li');
  for (const [tag,value] of [['time',now.toTimeString().slice(0,8)],['code',action],['span',text]]) {
    const cell = document.createElement(tag);
    cell.textContent = value;
    row.append(cell);
  }
  $('log').prepend(row);
}

function invalidate() {
  revision++;
  clearTimeout(expiryTimer);
  clearTimeout(scriptTimer);
  cancelAnimationFrame(playback);
  pending?.abort();
  pending = plan = null;
}

function setPhase(next, message, kind='') {
  phase = next;
  $('phase').textContent = phases[next];
  $('notice').textContent = message;
  $('notice').dataset.kind = kind;
  const locked = ['running','stopped','done'].includes(phase);
  $('preview').disabled = phase !== 'selected';
  $('go').disabled = phase !== 'ready';
  $('cancel').disabled = !['loading','ready','running'].includes(phase);
  $('cancel').textContent = phase==='running' ? '中止回放' : '取消计划';
  $('auto').disabled = phase==='running' || phase==='loading';
  $('sceneNumber').textContent = 'SCENE 0' + (scene+1);
  $('objects').innerHTML = objects.map(({slot,color},i) =>
    `<button data-slot="${slot}" aria-pressed="${selected===slot}" ${locked?'disabled':''}>
    <i style="background:${palette[color][1]}"></i>0${i+1} · ${color}</button>`).join('');
  const coords = selected == null ? null : paths[selected].xyz;
  $('goal').innerHTML = [
    ['目标 XYZ',coords ? coords.join(' / ')+' mm':'—'],
    ['轨迹采样', plan ? plan.frames.length+' 点':'—'],
    ['最小手桌间距', plan ? plan.clearance.toFixed(1)+' mm':'—'],
  ].map(([name,value])=>`<div>${name}<strong>${value}</strong></div>`).join('');
  draw();
}

function draw() {
  $('scene').innerHTML = paintScene({frame,objects,selected,plan,top:topView,
    moving:['running','stopped','done'].includes(phase)});
  $('tcp').innerHTML = frame.points.at(-1).map((v,i)=>
    `<div><b>${'XYZ'[i]}</b>${v.toFixed(1)}</div>`).join('');
  $('joints').innerHTML = frame.deg.map((v,i)=>`<div><span>J${i+1}</span>${v.toFixed(1)}°</div>`).join('');
  const seconds = ms => (ms/1000).toFixed(2);
  $('clock').textContent = seconds(frame.ms)+' / '+seconds(plan?.frames.at(-1).ms ?? frame.ms)+' s';
}

function reset(nextScene = false) {
  if (['running','loading','ready'].includes(phase)) record('cancel','重置场景，取消当前计划。',{id:revision});
  invalidate();
  if (nextScene) scene = (scene+1)%6;
  objects = [0,1,2].map(i=>({slot:3*(scene%2)+i,color:['绿','蓝','橙'][(i+scene)%3]}));
  selected = null;
  frame = paths[0].frames[0];
  setPhase('idle','点击画面中的蓝色瓶子，或用下方按钮选择目标。');
  record('look', '场景 0'+(scene+1)+' 已就绪，机械臂处于初始姿态。',{objects});
}

function select(slot) {
  if (['running','stopped','done'].includes(phase)) return;
  invalidate();
  const target = objects.find(o=>o.slot===slot);
  if (!target) {
    selected = null;
    record('select','未命中瓶子，原计划已清除。');
    return setPhase('idle','这里没有可选目标，请点击瓶身。','error');
  }
  selected = slot;
  const xyz = paths[slot].xyz;
  record('select',`选中${target.color}瓶，悬停目标为 [${xyz.join(', ')}] mm。`,{xyz});
  setPhase('selected',`已选中${target.color}瓶。点击「预演轨迹」查看路径和间距，机械臂会保持静止。`);
}

async function preview(automatic=false) {
  if (phase!=='selected') return;
  invalidate();
  const id = revision;
  const slot = selected;
  const start = performance.now();
  setPhase('loading','正在读取仿真轨迹…');
  try {
    let result = paths[slot];
    if (online) {
      pending = new AbortController();
      const timeout = setTimeout(()=>{ if (revision===id) pending?.abort(); },5000);
      try {
        const response = await fetch('/api/preview/'+slot,{signal:pending.signal,cache:'no-store'});
        if (!response.ok) throw Error();
        result = await response.json();
      } finally { clearTimeout(timeout); }
    }
    if (revision!==id) return;
    if (result.slot!==slot || result.xyz.join()!==paths[slot].xyz.join() ||
        !Number.isFinite(result.clearance) || !Array.isArray(result.frames) || result.frames.length<2 ||
        !result.frames.every((f,i)=>Number.isFinite(f.ms) && (i ? f.ms>result.frames[i-1].ms : f.ms===0) &&
          f.deg.length===7 && f.deg.every(Number.isFinite) &&
          f.points.length===7 && f.points.every(p=>p.length===3 && p.every(Number.isFinite)))) throw Error();
    plan = result;
    expires = performance.now()+60000;
    expiryTimer = setTimeout(expire,60000);
    record('preview',`计划 P${id}，预计 ${(plan.frames.at(-1).ms/1000).toFixed(2)} 秒。仅检查简化模型。`,
      {id, latency_ms:Math.round(performance.now()-start), xyz:plan.xyz, clearance_mm:plan.clearance});
    setPhase('ready','虚线为 TCP 轨迹。60 秒内可模拟执行一次，重新选点会取消计划。');
    if (automatic) scriptTimer = setTimeout(run,1300);
  } catch {
    if (revision!==id) return;
    invalidate();
    record('preview.error','计算超时或返回数据不可用，没有生成计划。');
    setPhase('selected','预演失败。请检查仿真服务后重试。','error');
  }
}

function expire() {
  if (phase!=='ready') return;
  invalidate();
  record('expired','计划已过期。');
  setPhase('selected','计划已过期，请重新预演。','error');
}

function run() {
  if (phase!=='ready') return;
  if (performance.now()>=expires) return expire();
  clearTimeout(expiryTimer);
  clearTimeout(scriptTimer);
  const start = performance.now(), id = revision;
  const frames = plan.frames;
  let i = 0;
  record('sim.goto',`回放计划 P${id}。`,{id});
  setPhase('running','正在按仿真时间回放。可随时中止或重置。');
  function tick(now) {
    if (revision!==id || phase!=='running') return;
    const t = now-start;
    while(i+1<frames.length && frames[i+1].ms<=t) i++;
    if(i===frames.length-1) {
      frame=frames[i];
      const blue = paths[objects.find(o=>o.color==='蓝').slot].xyz;
      const error = Math.hypot(...frame.points.at(-1).map((v,j)=>v-blue[j]));
      const success = error<=1;
      const message = success ? '已到蓝瓶上方，仿真误差 '+error.toFixed(2)+' mm。可换场景再试。' :
        '没有到达蓝瓶上方。请重置仿真，重新观察瓶子颜色。';
      record('sim.result',message,{id,success,error_mm:error,actual:frame.points.at(-1),goal:blue});
      return setPhase('done',message,success?'success':'error');
    }
    const a=frames[i], b=frames[i+1], ratio=Math.max(0,(t-a.ms)/(b.ms-a.ms));
    const interpolate=(p,q)=>p.map((v,j)=>v+(q[j]-v)*ratio);
    frame={ms:Math.max(0,t),deg:interpolate(a.deg,b.deg),points:a.points.map((p,k)=>interpolate(p,b.points[k]))};
    draw();
    playback=requestAnimationFrame(tick);
  }
  playback=requestAnimationFrame(tick);
}

$('scene').onclick = $('objects').onclick = e => select(Number(e.target.closest('[data-slot]')?.dataset.slot));
$('preview').onclick = ()=>preview();
$('go').onclick = run;
$('cancel').onclick = ()=>{
  const running = phase==='running';
  record('cancel',running?'回放中止，画面已冻结。':'已取消计划。',{id:revision});
  invalidate();
  setPhase(running?'stopped':'selected',running?'已中止，请重置仿真后重试。':'计划已取消，请重新预演。');
};
$('reset').onclick = ()=>reset();
$('change').onclick = ()=>reset(true);
$('auto').onclick = ()=>{
  reset();
  record('demo','内置脚本按颜色选择目标并回放，未调用模型。');
  select(objects.find(o=>o.color==='蓝').slot);
  preview(true);
};
for(const view of ['top','oblique']) $(view).onclick = ()=>{
  topView=view==='top';
  $('top').setAttribute('aria-pressed',topView);
  $('oblique').setAttribute('aria-pressed',!topView);
  draw();
};
$('save').onclick = ()=>{
  const content = JSON.stringify({mode:'simulation',source:$('source').textContent,events},null,2);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  a.download='fr3-demo-'+Date.now()+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
if (online) $('source').textContent=dynamic ? 'HTTP · 即时规划' : 'HTTP · 预计算轨迹';
reset();
