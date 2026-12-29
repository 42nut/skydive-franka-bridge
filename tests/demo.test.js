// Exercise the shipped scripts with a small DOM and a virtual clock, without a browser or socket.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {join} = require('node:path');
const source = file => fs.readFileSync(join(__dirname,'../demo',file),'utf8');
const packaged = process.env.DEMO_HTML && fs.readFileSync(process.env.DEMO_HTML,'utf8');
const html = packaged || source('index.html');

function setup(http=false) {
  const element = ()=>({dataset:{},children:[],append(){},prepend(item){this.children.unshift(item)},
    setAttribute(name,value){this[name]=value},click(){if(!this.disabled) return this.onclick()}});
  const ui = Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],element()]));
  let time=0, id=0;
  const tasks = new Map();
  const setTimeout=(callback,delay)=>{tasks.set(++id,{callback,at:time+delay});return id};
  function advance(ms) {
    const end=time+ms;
    while(tasks.size) {
      const [key,task] = [...tasks].sort((a,b)=>a[1].at-b[1].at)[0];
      if(task.at>end) break;
      tasks.delete(key);
      time=task.at;
      task.callback(time);
    }
    time=end;
  }
  const context = vm.createContext({
    document:{body:{dataset:{planner:http?'http':''}},getElementById:id=>ui[id],createElement:element},
    performance:{now:()=>time},setTimeout,clearTimeout:key=>tasks.delete(key),
    requestAnimationFrame:cb=>setTimeout(cb,20),cancelAnimationFrame:key=>tasks.delete(key),AbortController,
  });
  const evaluate = code => vm.runInContext(code,context);
  const scripts = packaged ? Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]) :
    ['paths.js','scene.js','app.js'].map(source);
  for(const script of scripts) evaluate(script);
  const select=slot=>ui.scene.onclick({target:{closest:()=>slot==null?null:{dataset:{slot:String(slot)}}}});
  return {evaluate,ui,select,advance,context};
}

test('all six layouts reach blue using scripted playback, no hardware or model',()=>{
  const {ui,advance,evaluate}=setup();
  for(let n=0;n<6;n++) {
    assert.match(ui.scene.innerHTML,/选择蓝色瓶子/);
    ui.auto.click();
    assert.equal(evaluate('phase'),'ready');
    advance(7000);
    assert.equal(evaluate('phase'),'done');
    assert.equal(evaluate('events.at(-1).success'),true);
    assert.equal(ui.go.disabled,true);
    ui.change.click();
  }
  assert.equal(evaluate('scene'),0);
});

test('preview is stationary, changing target, empty clicks, expiry and cancel invalidate plans',async()=>{
  const {ui,select,advance,evaluate}=setup();
  const start=ui.tcp.innerHTML;
  assert.equal(ui.go.disabled,true);
  select(1);
  await ui.preview.click();
  assert.equal(start,ui.tcp.innerHTML);
  assert.equal(ui.go.disabled,false);
  ui.top.click();
  assert.equal(ui.top['aria-pressed'],true);
  select(0);
  assert.equal(ui.go.disabled,true);
  await ui.preview.click();
  ui.cancel.click();
  assert.equal(ui.go.disabled,true);
  await ui.preview.click();
  advance(60001);
  assert.equal(evaluate('plan'),null);
  assert.equal(ui.go.disabled,true);
  await ui.preview.click();
  select(null);
  assert.equal(evaluate('phase'),'idle');
  ui.auto.click();
  select(2);
  advance(10000);
  assert.equal(start,ui.tcp.innerHTML);
});

test('wrong target fails, mid-flight cancellation freezes and reset restores the initial state',async()=>{
  const {ui,select,advance,evaluate}=setup();
  const start = ui.tcp.innerHTML;
  select(0);
  await ui.preview.click();
  ui.go.click();
  advance(5000);
  assert.equal(evaluate('events.at(-1).success'),false);
  ui.reset.click();
  ui.auto.click();
  advance(2000);
  ui.cancel.click();
  const stopped=ui.tcp.innerHTML;
  assert.notEqual(start,stopped);
  advance(10000);
  assert.equal(ui.tcp.innerHTML,stopped);
  assert.equal(evaluate('phase'),'stopped');
  ui.reset.click();
  assert.equal(ui.tcp.innerHTML,start);
});

test('delayed, mismatched and failed HTTP previews cannot enable playback',async()=>{
  const {context,ui,select,evaluate,advance}=setup(true);
  let resolve;
  context.fetch=()=>new Promise(r=>resolve=r);
  select(0);
  const old=ui.preview.click();
  select(1);
  resolve({ok:true,json:()=>evaluate('paths[0]')});
  await old;
  assert.equal(evaluate('phase'),'selected');
  for(const response of [{ok:false},{ok:true,json:()=>evaluate('paths[0]')}]) {
    context.fetch=async()=>response;
    await ui.preview.click();
    assert.equal(ui.go.disabled,true);
  }
  context.fetch=async url=>({ok:true,json:()=>evaluate('paths['+url.split('/').at(-1)+']')});
  await ui.preview.click();
  ui.go.click();
  advance(5000);
  assert.equal(evaluate('events.at(-1).success'),true);
});
