// The same orthographic projection draws both the interactive targets and the FR3.
const palette = {
  蓝: ['#8be1ff', '#1788ff', '#1241a6'],
  橙: ['#ffe3a2', '#ff913a', '#ba4319'],
  绿: ['#b6ffcc', '#42cf91', '#107465']
};

function project([x,y,z=0], top) {
  return top ? [300 + .94*x, 330 - .96*y] :
    [285 + .82*x + .39*y, 374 + .208*x - .41*y - .432*z];
}

function paintScene({frame, objects, selected, plan, top, moving}) {
  const pos = point => project(point, top);
  const at = point => pos(point).join(',');
  const gradient = (id, colors) => `<linearGradient id="${id}">
    ${colors.map((c,i) => `<stop offset="${100*i/(colors.length-1)}%" stop-color="${c}"/>`).join('')}
  </linearGradient>`;
  const defs = `<defs>
    <radialGradient id="bg"><stop stop-color="#203446"/><stop offset="1" stop-color="#101c28"/></radialGradient>
    <radialGradient id="joint" cx=".32" cy=".2" r=".85">
    <stop stop-color="#ffffff"/><stop offset=".55" stop-color="#d3deea"/><stop offset=".9" stop-color="#8d9eb0"/><stop offset="1" stop-color="#5a7288"/></radialGradient>
    ${gradient('metal',['#63798d','#d4e0ed','#ffffff','#dae4ef','#92a6bc','#536881'])}
    ${gradient('dark',['#0a1019','#38495a','#192431','#0b111a'])}
    ${Object.entries(palette).map(([name,[light,c,dark]])=>gradient(name,[dark,c,light,c,c,dark])).join('')}
  </defs>`;
  let grid = '';
  for(let n=-1800;n<=1800;n+=100) {
    grid += `M${at([n,-1800])} L${at([n,1800])} M${at([-1800,n])} L${at([1800,n])} `;
  }
  const floor = `<rect width="940" height="660" fill="url(#bg)"/>
    <path d="${grid}" stroke="#7598b7" stroke-opacity=".15" fill="none"/>
    <polygon points="${[[270,-300],[630,-300],[630,300],[270,300]].map(at).join(' ')}"
      stroke="#77e8df" stroke-opacity=".41" stroke-width="1.5" stroke-dasharray="7 7" fill="#52bfb6" fill-opacity=".05"/>`;
  const [bx,by] = pos([0,0]);
  const base = `<g transform="translate(${bx} ${by}) scale(1 ${top?1:.55})">
      <ellipse cx="14" cy="10" rx="102" ry="99" fill="#060e17" opacity=".65"/>
      <circle r="89" fill="#223040" stroke="#526679" stroke-width="3"/>
      <circle r="74" fill="#0b1521" stroke="#435464" stroke-width="3"/>
      ${Array.from({length:8},(_,i)=>`<circle cx="81" r="4" fill="#9babbe" transform="rotate(${i*45})"/>`).join('')}
      <circle r="65" fill="url(#metal)"/></g>`;

  function bottle({slot,color}, index) {
    const [x,y] = pos([...paths[slot].xyz.slice(0,2),0]);
    const active = slot === selected;
    const [light,c,dark] = palette[color];
    return `<g transform="translate(${x} ${y})" role="button" data-slot="${slot}" aria-label="选择${color}色瓶子" aria-disabled="${!!moving}">
      <ellipse cx="10" cy="3" rx="46" ry="${top?39:21}" fill="#020916" opacity=".6"/>
      <ellipse class="halo" rx="52" ry="${top?52:30}" fill="none" stroke="#68ffde" stroke-opacity="${active?1:.22}" stroke-width="${active?3:1.5}"/>
      <g transform="translate(0 ${top?0:-66})">
        ${top?'':`<path d="M-35 0 V62 A35 16 0 0 0 35 62 V0 Z" fill="url(#${color})"/>
        <path d="M-35 18 Q0 44 35 18 V43 Q0 69 -35 43Z" fill="#f5ffff" opacity=".88"/>
        <text y="43" font-family="sans-serif" font-size="15" font-weight="bold" text-anchor="middle" fill="${dark}">0${index+1}</text>`}
        <ellipse rx="35" ry="${top?35:16}" fill="${c}" stroke="${light}" stroke-width="1.5"/>
        <ellipse rx="19" ry="${top?19:10}" fill="${dark}"/>
        ${top?'':'<rect x="-17" y="-16" width="34" height="16" fill="url(#dark)"/>'}
        <ellipse cy="${top?0:-16}" rx="17" ry="${top?17:8}" fill="#364655" stroke="#93a9bd"/>
        <rect x="-10" y="${top?-6:-26}" width="39" height="12" rx="5" fill="#e2effb"/>
      </g>
      <rect x="-47" y="${top?-43:-95}" width="94" height="${top?86:115}" fill="transparent"/>
    </g>`;
  }
  const tcp = frame.points.at(-1);
  const [tx,ty] = pos(tcp);
  const [px,py] = pos([tcp[0],tcp[1]]);
  let path = '';
  if(plan) {
    const [x,y] = pos(plan.xyz);
    const [u,v] = pos(plan.xyz.slice(0,2));
    path = `<path d="M${x} ${y} L${u} ${v}" stroke="#6afed5" stroke-dasharray="3 5" stroke-width="2"/>
    <polyline points="${plan.frames.map(f=>at(f.points.at(-1))).join(' ')}" stroke="#6afed5" stroke-width="4" stroke-dasharray="9 7" fill="none"/>
    <circle cx="${x}" cy="${y}" r="10" fill="#163835" stroke="#6afed5" stroke-width="3"/>`;
  }

  function link(a,b,width,label='') {
    const [x,y]=pos(a), [u,v]=pos(b);
    const len=Math.hypot(u-x,v-y);
    if(len<2) return '';
    const angle=Math.atan2(v-y,u-x)*180/Math.PI-90;
    return `<g transform="translate(${x} ${y}) rotate(${angle})">
      <rect x="${-width/2}" width="${width}" height="${len}" fill="url(#metal)"/>
      <rect x="${-width/2}" y="${len*.72}" width="${width}" height="6" fill="#1a2939" opacity=".8"/>
      ${label && len>155?`<text transform="translate(-5 ${len/2}) rotate(90)" text-anchor="middle" font-weight="bold" letter-spacing="2" fill="#354355" font-family="sans-serif" font-size="14">${label}</text>`:''}
    </g>`;
  }
  function joint(point,r) {
    const [x,y]=pos(point);
    return `<g transform="translate(${x} ${y})">
      <circle r="${r}" fill="url(#joint)"/>
      <circle r="${r*.66}" fill="#243240" stroke="#728397" stroke-width="2"/>
      <circle r="${r*.48}" fill="url(#dark)" stroke="#5b6b7d" stroke-width="1.5"/>
      <path d="M${-r*.38} 0 A${r*.38} ${r*.38} 0 0 1 0 ${-r*.38}" fill="none" stroke="#5df4d0" stroke-width="3"/>
      </g>`;
  }
  const [a,b,c,d,e,f] = frame.points;
  const arm = `${link([0,0],a,92)}${link(a,b,78)}${joint(a,51)}
    ${link(b,c,80)}${joint(b,42)}${link(c,d,71,'FRANKA')}${joint(c,43)}
    ${link(d,e,61)}${joint(d,39)}${link(e,f,56)}${joint(e,32)}
    ${top?'':`<g transform="translate(${tx} ${ty})">
      <rect x="-27" y="-82" width="54" height="22" rx="6" fill="url(#dark)"/>
      <rect x="-22" y="-60" width="44" height="33" rx="9" fill="url(#metal)"/>
      ${[-18,-6,6,18].map((i,j)=>`<path d="M${i} -32 l${i*.4} 15 l${i*-.18} ${j===0||j===3?12:17}" stroke="#849aaf" stroke-width="9" stroke-linecap="round" fill="none"/>`).join('')}
      <path d="M-19 -47 l-18 13 3 17" fill="none" stroke="#d7e3f0" stroke-width="10" stroke-linecap="round"/>
    </g>`}`;
  const reticle = `<g stroke="#65f8d6" fill="none" stroke-width="2">
    <path d="M${tx} ${ty}L${px} ${py}" stroke-dasharray="3 5" stroke-opacity=".55"/>
    <ellipse cx="${px}" cy="${py}" rx="13" ry="${top?13:6}"/>
    <circle cx="${tx}" cy="${ty}" r="12" fill="#0f3435" fill-opacity=".5"/>
    <path d="M${tx-19} ${ty}h38 M${tx} ${ty-19}v38"/></g>`;
  const axis = `<g transform="translate(63 598)" font-family="monospace" font-size="15" stroke-width="3">
    <path d="M0 0 l${top?'49 0':'49 14'}" stroke="#ff9d86"/><text x="55" y="${top?5:20}" fill="#ff9d86">X</text>
    <path d="M0 0 l${top?'0 -46':'35 -28'}" stroke="#61edce"/><text x="${top?-6:40}" y="${top?-52:-29}" fill="#61edce">Y</text>
    ${top?'':'<path d="M0 0 v-57" stroke="#78b7ff"/><text x="-5" y="-64" fill="#78b7ff">Z</text>'}
    <circle r="4" fill="#e9f4fc"/></g>`;
  return defs + floor + base + objects.map(bottle).join('') + (top ? `<g opacity=".60">${arm}</g>` : arm) + path + reticle + axis;
}
