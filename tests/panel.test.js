const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../panel.html'),'utf8').split('<script>')[1].split('</script>')[0]
const elements={},buttons=[],sent=[],ticks=[]
function el(){return {style:{},dataset:{},append(b){buttons.push(b)},setAttribute(){}}}
const doc={getElementById(id){return elements[id]??=el()},querySelector:el,querySelectorAll(q){return q==='[data-key]'?buttons:[]},createElement:el,addEventListener(k,f){this[k]=f}}
let ws
class Socket{constructor(){ws=this;this.readyState=1}send(m){sent.push(JSON.parse(m))}close(){this.readyState=3}}
new Function('document','location','WebSocket','setTimeout','setInterval',source)(doc,{host:'localhost:28960'},Socket,()=>{},f=>ticks.push(f))
const arm={xyz:[0,0,0],hand:'张开'}
const ack=(id,locked=false)=>ws.onmessage({data:JSON.stringify({id,locked,left:arm,right:arm})})
const key=(key,repeat=false)=>doc.keydown({key,repeat})
key('g');ack(0);key('2');key('w',true);key('w');key('a');key('Escape');ack(1);ack(2,true);key('g');elements.reset.onclick();ack(3);buttons[16].onclick();ack(4)
buttons[0].onclick();ack(5)
key('s');ack(6)

if(sent.map(x=>x.key).join()!= 'w,stop,reset,o,w,s'||
    sent.some((x,i)=>x.side!==(i<4?'right':'left')||x.id!==i+1))throw Error(JSON.stringify(sent))
ticks.forEach(f=>f())
for(const [i,path] of ['/frame','/frame/left','/frame/right'].entries()){
  if(!elements['cam'+i].src.startsWith(path+'?'))throw Error('camera mapping')
}
elements.cam0.onload()
elements.cam1.onerror()
if(!elements.empty0.hidden||elements.empty1.hidden)throw Error('feed isolation')
doc.getElementById('board').hidden=true
elements.view.onclick()
if(elements.board.hidden)throw Error('simulation overlay')

const before=sent.length
elements.leftpreset.value='l02_ep22'
buttons[7].onclick()
if(sent.at(-1).template!=='l02_ep22'||sent.at(-1).key!=='p')throw Error('template')
ack(7)
buttons[8].onclick()
ws.onmessage({data:JSON.stringify({id:8,status:'running',left:arm,right:arm})})
key('w')
if(sent.length!==before+2)throw Error('pipelining')
key('Escape')
ack(8)
ack(9,true)
if(!buttons[20].disabled)throw Error('stop')
elements.reset.onclick()
ack(10)
buttons[20].onclick()
ack(11)
ws.onclose()
key('w')
if(sent.at(-1).key!=='roll-'||sent.at(-1).step!==5)throw Error('rotation')
