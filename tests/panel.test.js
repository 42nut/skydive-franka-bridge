const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../panel.html'),'utf8').split('<script>')[1].split('</script>')[0]
const elements={},buttons=[],sent=[]
function el(){return {style:{},dataset:{},append(b){buttons.push(b)},setAttribute(){}}}
const doc={getElementById(id){return elements[id]??=el()},querySelector:el,querySelectorAll(q){return q==='[data-key]'?buttons:[]},createElement:el,addEventListener(k,f){this[k]=f}}
let ws
class Socket{constructor(){ws=this;this.readyState=1}send(m){sent.push(JSON.parse(m))}close(){this.readyState=3}}
new Function('document','location','WebSocket','setTimeout','setInterval',source)(doc,{host:'localhost:28960'},Socket,()=>{},()=>{})
const arm={xyz:[0,0,0],hand:'张开'}
const ack=(id,locked=false)=>ws.onmessage({data:JSON.stringify({id,locked,left:arm,right:arm})})
const key=(key,repeat=false)=>doc.keydown({key,repeat})
key('g');ack(0);key('2');key('w',true);key('w');key('a');key('Escape');ack(1);ack(2,true);key('g');elements.reset.onclick();ack(3);buttons[6].onclick();ws.onclose();key('a')
if(sent.map(x=>x.key).join()!= 'w,stop,reset,o'||sent.some((x,i)=>x.side!=='right'||x.id!==i+1))throw Error(JSON.stringify(sent))
