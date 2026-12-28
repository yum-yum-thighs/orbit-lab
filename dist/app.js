import {DEFAULTS,Simulation,makeField,circularSpeed,orbitInfo,conicPoints} from './physics.js';

const $=id=>document.getElementById(id);
const COLORS={green:'#245b49',orange:'#cb7546',gray:'#a2a58e',grid:'#e1e7d8',text:'#89977c',light:'#d7e0cb'};
let config={...DEFAULTS},sim,info,history=[],trail=[],running=false,rate=1,lastFrame=0,lastSample=-1,plotDirty=true,currentView='playground';
let predicted=[],camera={cx:0,cy:0,scale:40},autoFit=true,drag=null,potentialBounds=null,toastTimer;
const canvasNames=['orbit','potential','energy','ecc'];
const surfaces=Object.fromEntries(canvasNames.map(name=>[name,{el:$(name+'-canvas'),ctx:$(name+'-canvas').getContext('2d'),w:0,h:0}]));
const number=(v,d=3)=>Number.isFinite(v)?v.toFixed(d):'∞';
const compact=v=>Math.abs(v)>=10000?v.toExponential(1):Math.abs(v)>=100?number(v,1):Math.abs(v)>=10?number(v,2):number(v,3);

function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3400);}
function resizeSurface(s){const box=s.el.getBoundingClientRect();if(!box.width||!box.height)return;const dpr=Math.min(window.devicePixelRatio||1,2);s.w=box.width;s.h=box.height;s.el.width=Math.round(s.w*dpr);s.el.height=Math.round(s.h*dpr);s.ctx.setTransform(dpr,0,0,dpr,0,0);}
function resizeAll(){Object.values(surfaces).forEach(resizeSurface);fitCamera();plotDirty=true;drawAll();}
new ResizeObserver(()=>resizeAll()).observe(document.querySelector('.lab-grid'));

const pairs=[['mass-M','M'],['mass-m','m'],['strength','k'],['separation','r0'],['velocity','speed'],['angle','angle'],['exponent','n']];
function syncControls(edited=null){for(const [id,key] of pairs){const range=$(id),input=$(id+'-number');if(input.id!==edited)input.value=Number(config[key].toFixed(key==='angle'?0:2));range.value=config[key];range.style.setProperty('--progress',100*(Number(range.value)-Number(range.min))/(Number(range.max)-Number(range.min))+'%');}$('potential').value=config.potential;$('expression').value=config.expression;$('power-control').hidden=config.potential!=='power';$('custom-control').hidden=config.potential!=='custom';
  const formula={gravity:'U(r) = −kMm / r',harmonic:'U(r) = ½ μkr²',power:Math.abs(config.n)<1e-9?'U(r) = μk ln r':'U(r) = μkrⁿ / n',custom:'U(r) = μΦ(r)'};
  $('potential-formula').textContent=formula[config.potential];
  let v;try{v=circularSpeed(config);}catch{v=null;}
  $('circular-value').textContent=v===null?'Unavailable':compact(v);$('circular-speed').disabled=v===null||v>30;
}

function reset({play=false,fit=true,edited=null}={}){
  try{const fresh=new Simulation(config);sim=fresh;info=orbitInfo(sim);$('expression-error').textContent='';}catch(e){$('expression-error').textContent=e.message;toast(e.message);return false;}
  running=play;history=[];trail=[];lastSample=-1;predicted=conicPoints(sim,info,Math.max(50,config.r0*4));
  sample();if(fit){autoFit=true;fitCamera();}syncControls(edited);updateInfo();updateTransport();plotDirty=true;drawAll();return true;
}
function sample(){const m=sim.metrics();history.push({...m,t:sim.t});trail.push({x:sim.x,y:sim.y});if(history.length>1400)history.shift();if(trail.length>2600)trail.shift();lastSample=sim.t;plotDirty=true;}
function updateTransport(){const text=running?'Running':sim.stopped?'Experiment stopped':sim.t>0?'Paused':'Ready to launch';$('orbit-status').lastChild.textContent=text;$('orbit-status').classList.toggle('running',running);$('play-pause').textContent=running?'Ⅱ':'▶';$('play-pause').setAttribute('aria-label',running?'Pause simulation':'Start simulation');$('stage-instruction').hidden=running||sim.t>0;$('orbit-warning').hidden=!sim.stopped;$('orbit-warning').textContent=sim.stopped;}
function updateInfo(){const m=sim.metrics();$('metric-energy').textContent=compact(m.E);$('metric-ecc').textContent=info.kepler?number(m.e):info.e===null?'—':number(info.e);$('metric-L').textContent=compact(m.L);$('metric-r').textContent=compact(m.r);$('energy-description').textContent=info.kepler?(Math.abs(sim.E0)/sim.energyScale<1e-8?'At escape threshold':sim.E0<0?'Bound system':'Unbound system'):Number.isFinite(info.ra)?'Bound radial interval':'No outer turn found';
  $('ecc-label').innerHTML=info.kepler?'ECCENTRICITY <em>e</em>':'RADIAL ECCENTRICITY <em>eᵣ</em>';$('ecc-description').textContent=info.kind;$('periapsis').innerHTML=(info.rp===0?'0':compact(info.rp))+' <small>d.u.</small>';$('apoapsis').innerHTML=(Number.isFinite(info.ra)?compact(info.ra):'∞')+' <small>d.u.</small>';
  $('radius-description').textContent=Math.abs(m.vr)<0.0005?'At a radial turning point':m.vr<0?'Moving closer':'Moving apart';$('time').textContent=number(sim.t,2);const drift=Math.abs(m.drift)*100;$('drift-badge').textContent='ΔE '+drift.toFixed(3)+'%';$('drift-badge').classList.toggle('warning',drift>0.1);
  if(info.kepler){$('ecc-chart-title').textContent='Eccentricity through time';$('ecc-chart-tag').textContent='ORBIT SHAPE';$('ecc-chart-summary').textContent='e = '+number(m.e);$('ecc-graph-note').textContent='A constant of the Kepler orbit';$('ecc-foot').textContent='A steady line means the conic keeps its shape, even as its speed changes.';}
  else {$('ecc-chart-title').textContent='Separation through time';$('ecc-chart-tag').textContent='RADIAL MOTION';$('ecc-chart-summary').textContent=info.e===null?'eᵣ undefined':'eᵣ = '+number(info.e);$('ecc-graph-note').textContent='Turning-point radial spread';$('ecc-foot').textContent='A general central orbit need not be a conic. Here the live trace shows r(t).';}
  $('valley-caption').textContent=Number.isFinite(info.ra)?'The green region lies below total E. Its edges are the radial turning points; the vertical gap is radial kinetic energy.':'The energy allows radii beyond the outer plot. No finite outer turning point was found in the search range.';
  let title,copy;
  if(info.kepler&&info.kind==='Radial motion'){title='A direct throw has no angular barrier.';copy='With zero tangential speed, L = 0. Gravity pulls the bodies toward a point-mass collision; the simulation stops before the singularity.';}
  else if(info.kepler&&info.e<0.001){title='At the bottom of the valley.';copy='The radial kinetic energy is zero. Attraction supplies exactly the acceleration needed to keep the separation constant.';}
  else if(info.kepler&&sim.E0>=-1e-8*sim.energyScale){title=Math.abs(sim.E0)<1e-8*sim.energyScale?'Just enough energy to escape.':'An open road to infinity.';copy='There is no finite farthest approach. The energy line reaches the outer accessible region, giving a parabolic or hyperbolic trajectory.';}
  else if(info.kepler){title='Speed along an ellipse';copy='The bodies accelerate as they approach and slow down as they separate. Energy and eccentricity stay constant during an ideal gravitational orbit.';}
  else{title='A central force still conserves energy and momentum.';copy='The potential changes the path and its turning points. The radial eccentricity measures spread; it is not the Kepler conic eccentricity.';}
  $('insight-title').textContent=title;$('insight-copy').textContent=copy;
}

for(const [id,key] of pairs){
  $(id).addEventListener('input',()=>{const old={...config};config[key]=Number($(id).value);if(!reset())config=old;document.querySelectorAll('[data-preset]').forEach(b=>b.classList.remove('selected'));});
  $(id+'-number').addEventListener('input',()=>{const input=$(id+'-number'),value=Number(input.value);if(input.value.trim()===''||!Number.isFinite(value)||value<Number(input.min)||value>Number(input.max))return;const old={...config};config[key]=value;if(!reset({edited:input.id}))config=old;document.querySelectorAll('[data-preset]').forEach(b=>b.classList.remove('selected'));});
  $(id+'-number').addEventListener('change',()=>{const input=$(id+'-number'),value=Number(input.value);if(input.value.trim()===''||!Number.isFinite(value)||value<Number(input.min)||value>Number(input.max)){input.value=config[key];toast('Choose a value between '+input.min+' and '+input.max+'.');return;}const old={...config};config[key]=value;if(!reset()){config=old;syncControls();}document.querySelectorAll('[data-preset]').forEach(b=>b.classList.remove('selected'));});
}
$('potential').addEventListener('change',()=>{const old={...config};config.potential=$('potential').value;config.k=config.potential==='harmonic'?0.3:1;config.n=1;
  try{config.speed=(circularSpeed(config)||1.5)*0.8;config.angle=90;if(!reset()){config=old;syncControls();}}catch(e){config=old;syncControls();toast(e.message);}document.querySelectorAll('[data-preset]').forEach(b=>b.classList.remove('selected'));});
$('apply-expression').addEventListener('click',()=>{const old=config.expression;config.expression=$('expression').value.trim();if(!reset()){config.expression=old;}else toast('Custom potential applied. Press play to launch.');});
$('circular-speed').addEventListener('click',()=>{const v=circularSpeed(config);if(v!==null&&v<=30){config.speed=v;config.angle=90;reset();toast('Circular launch prepared: radial speed is zero.');}});
$('launch').addEventListener('click',()=>reset({play:true}));$('reset-all').addEventListener('click',()=>{config={...DEFAULTS};reset();selectPreset('ellipse');toast('Default experiment restored.');});
$('play-pause').addEventListener('click',()=>{if(sim.stopped){reset({play:true});return;}running=!running;updateTransport();});
$('restart').addEventListener('click',()=>reset({play:running}));$('step').addEventListener('click',()=>{running=false;sim.advance(0.1);sample();updateInfo();updateTransport();drawAll();});
$('time-speed').addEventListener('change',()=>rate=Number($('time-speed').value));$('show-trail').addEventListener('change',()=>drawOrbit());$('fit-orbit').addEventListener('click',()=>{autoFit=true;fitCamera(true);drawOrbit();});
function selectPreset(name){document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('selected',b.dataset.preset===name));}
function preset(name){config={...DEFAULTS};const vc=circularSpeed(config);if(name==='circle')config.speed=vc;if(name==='parabola')config.speed=Math.sqrt(2)*vc;if(name==='hyperbola')config.speed=Math.sqrt(2)*vc*1.13;if(name==='binary'){config.M=6;config.m=6;config.speed=circularSpeed(config)*0.82;}selectPreset(name);reset({play:true});}
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>preset(b.dataset.preset)));
document.querySelectorAll('[data-experiment]').forEach(b=>b.addEventListener('click',()=>{location.hash='#playground';const kind=b.dataset.experiment;if(kind==='escape')preset('parabola');if(kind==='mass')preset('binary');if(kind==='precession'){config={...DEFAULTS,potential:'custom',speed:1.5};selectPreset('');reset({play:true});toast('Gravity plus a harmonic field: watch the orbit precess.');}}));
$('valley-help').addEventListener('click',()=>location.hash='#d-valley');

function showView(){const hash=location.hash.slice(1);const view=hash.startsWith('d-')?'derivation':['derivation','guide'].includes(hash)?hash:'playground';currentView=view;document.querySelectorAll('.view').forEach(s=>s.hidden=s.id!==view);document.querySelectorAll('[data-view]').forEach(a=>{a.classList.toggle('active',a.dataset.view===view);if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});if(view==='playground'){requestAnimationFrame(resizeAll);}else{running=false;updateTransport();}if(hash.startsWith('d-'))requestAnimationFrame(()=>$(hash)?.scrollIntoView());else if(hash)window.scrollTo({top:0,behavior:'instant'});}
window.addEventListener('hashchange',showView);

function fitCamera(includeTrail=true){const s=surfaces.orbit;if(!s.w||!s.h||!sim)return;const points=predicted.length?predicted:[{x:config.r0,y:0},{x:-config.r0*.7,y:config.r0*.7},{x:0,y:-config.r0*.7}];let minX=0,maxX=0,minY=0,maxY=0;const f1=-config.m/(config.M+config.m),f2=config.M/(config.M+config.m);for(const p of [...points,...(includeTrail?trail:[])])for(const f of [f1,f2]){const x=p.x*f,y=p.y*f;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  if(!info.kepler&&Number.isFinite(info.ra)){const r=Math.min(info.ra,60)*Math.max(Math.abs(f1),f2);minX=Math.min(minX,-r);maxX=Math.max(maxX,r);minY=Math.min(minY,-r);maxY=Math.max(maxY,r);}
  // An escape trajectory has no complete bounded view: fit the launch neighborhood.
  if(!Number.isFinite(info.ra)&&sim.t<0.01){minX=-config.r0;maxX=config.r0*1.6;minY=-config.r0;maxY=config.r0;}
  camera={cx:(minX+maxX)/2,cy:(minY+maxY)/2,scale:Math.min((s.w-80)/Math.max(2,maxX-minX),(s.h-90)/Math.max(2,maxY-minY))};
}
const screen=(x,y)=>({x:surfaces.orbit.w/2+(x-camera.cx)*camera.scale,y:surfaces.orbit.h/2-(y-camera.cy)*camera.scale});
function clear(s){s.ctx.clearRect(0,0,s.w,s.h);}
function line(ctx,points,color,width=1,dash=[]){if(points.length<2)return;ctx.beginPath();let pen=false;for(const p of points){if(!Number.isFinite(p.x)||!Number.isFinite(p.y)){pen=false;continue;}if(!pen){ctx.moveTo(p.x,p.y);pen=true;}else ctx.lineTo(p.x,p.y);}ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);}
function dot(ctx,x,y,r,color,stroke=null){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}}
function arrow(ctx,a,b,color,width=1.5){line(ctx,[a,b],color,width);const angle=Math.atan2(b.y-a.y,b.x-a.x),head=6;line(ctx,[{x:b.x-head*Math.cos(angle-.4),y:b.y-head*Math.sin(angle-.4)},b,{x:b.x-head*Math.cos(angle+.4),y:b.y-head*Math.sin(angle+.4)}],color,width);}
function niceStep(range,ticks=5){const raw=Math.max(range,1e-12)/ticks,p=10**Math.floor(Math.log10(raw)),f=raw/p;return (f<=1?1:f<=2?2:f<=5?5:10)*p;}
function tickLabel(v,step){if(Math.abs(v)<step*.001)v=0;return Math.abs(v)>=10000||Math.abs(v)>0&&Math.abs(v)<0.001?v.toExponential(0):v.toFixed(Math.max(0,-Math.floor(Math.log10(step))));}

function drawOrbit(){const s=surfaces.orbit,{ctx,w,h}=s;if(!w||!sim)return;clear(s);let bodies=sim.bodies();const bp=screen(bodies.primary.x,bodies.primary.y),bs=screen(bodies.secondary.x,bodies.secondary.y);
  if(autoFit&&!drag&&[bp,bs].some(p=>p.x<20||p.x>w-20||p.y<40||p.y>h-35)){fitCamera();}
  const step=niceStep(w/camera.scale,9),wx0=camera.cx-w/(2*camera.scale),wx1=camera.cx+w/(2*camera.scale),wy0=camera.cy-h/(2*camera.scale),wy1=camera.cy+h/(2*camera.scale);
  ctx.lineWidth=.65;ctx.strokeStyle='#2b404b';ctx.beginPath();for(let x=Math.ceil(wx0/step)*step;x<wx1;x+=step){const p=screen(x,0);ctx.moveTo(p.x,0);ctx.lineTo(p.x,h);}for(let y=Math.ceil(wy0/step)*step;y<wy1;y+=step){const p=screen(0,y);ctx.moveTo(0,p.y);ctx.lineTo(w,p.y);}ctx.stroke();
  const com=screen(0,0);ctx.strokeStyle='#526974';ctx.setLineDash([3,5]);ctx.beginPath();ctx.moveTo(com.x,0);ctx.lineTo(com.x,h);ctx.moveTo(0,com.y);ctx.lineTo(w,com.y);ctx.stroke();ctx.setLineDash([]);
  const f1=-config.m/(config.M+config.m),f2=config.M/(config.M+config.m);
  if(predicted.length){line(ctx,predicted.map(p=>screen(p.x*f2,p.y*f2)),'#a9bec6',1.35,[5,5]);if(config.m/config.M>.05)line(ctx,predicted.map(p=>screen(p.x*f1,p.y*f1)),'#c2ccba',.8,[3,5]);}
  if($('show-trail').checked&&trail.length>1){line(ctx,trail.map(p=>screen(p.x*f1,p.y*f1)),'#82e0c5',1.5);line(ctx,trail.map(p=>screen(p.x*f2,p.y*f2)),'#ffa55e',1.8);}
  const primary=screen(bodies.primary.x,bodies.primary.y),secondary=screen(bodies.secondary.x,bodies.secondary.y);
  line(ctx,[primary,secondary],'#cbd5bf',.75,[2,5]);line(ctx,[{x:com.x-5,y:com.y},{x:com.x+5,y:com.y}],'#8c9c7b',1);line(ctx,[{x:com.x,y:com.y-5},{x:com.x,y:com.y+5}],'#8c9c7b',1);
  const radius1=6+Math.min(9,Math.sqrt(config.M)*1.5),radius2=5+Math.min(8,Math.sqrt(config.m)*1.2);
  dot(ctx,primary.x,primary.y,radius1+5,'#82e0c532');dot(ctx,primary.x,primary.y,radius1,'#82e0c5','#fffefa');dot(ctx,secondary.x,secondary.y,radius2+5,'#ffa55e38');dot(ctx,secondary.x,secondary.y,radius2,'#ffa55e','#fffefa');
  ctx.font='11px Consolas, monospace';ctx.textAlign='center';ctx.fillStyle='#82e0c5';ctx.fillText('M = '+Number(config.M.toFixed(1)),primary.x,primary.y+radius1+17);ctx.fillStyle='#ffbc84';ctx.fillText('m = '+Number(config.m.toFixed(1)),secondary.x,secondary.y+radius2+17);
  if(sim.t<.01||drag){const a=config.angle*Math.PI/180,end={x:secondary.x+Math.cos(a)*config.speed*camera.scale*.9,y:secondary.y-Math.sin(a)*config.speed*camera.scale*.9};arrow(ctx,secondary,end,'#ffa55e',1.5);ctx.fillStyle='#ffa55e';ctx.textAlign='left';ctx.font='italic 12px Georgia';ctx.fillText('v₀',end.x+7,end.y+3);}
  const unit=niceStep(w/camera.scale,10);$('stage-scale').style.width=(unit*camera.scale)+'px';$('stage-scale').textContent=tickLabel(unit,unit)+' d.u.';
}

function drawPotential(){const s=surfaces.potential,{ctx,w,h}=s;if(!w||!sim)return;clear(s);const current=sim.metrics(),L=sim.L0,mu=sim.mu,E=sim.E0;
  const eff=r=>sim.field.U(r)+L*L/(2*mu*r*r);
  const xmax=Math.min(150,Math.max(config.r0*1.7,Number.isFinite(info.ra)?info.ra*1.25:config.r0*2.5,Math.min(current.r*1.15,150),2));
  const xmin=0,plot={left:46,right:w-17,top:29,bottom:h-40};
  let min=Infinity;for(let i=1;i<350;i++){const y=eff(xmax*i/350);if(Number.isFinite(y))min=Math.min(min,y);}
  let ymin=Math.min(min,E,current.U)*1.08,ymax=Math.max(E,0,Math.abs(sim.energyScale)*.22);
  if(ymin>=0)ymin=-Math.max(ymax*.05,.1);if(ymax-ymin<1e-8){ymin-=1;ymax+=1;}const padding=(ymax-ymin)*.10;ymin-=padding;ymax+=padding;
  const X=r=>plot.left+(r-xmin)/(xmax-xmin)*(plot.right-plot.left),Y=e=>plot.bottom-(e-ymin)/(ymax-ymin)*(plot.bottom-plot.top);
  potentialBounds={plot,xmax,ymin,ymax,X,Y,eff};
  ctx.font='9px "DM Sans", Arial';ctx.fillStyle=COLORS.text;ctx.textAlign='right';const ys=niceStep(ymax-ymin,4);for(let y=Math.ceil(ymin/ys)*ys;y<=ymax;y+=ys){line(ctx,[{x:plot.left,y:Y(y)},{x:plot.right,y:Y(y)}],COLORS.grid,.65);ctx.fillText(tickLabel(y,ys),plot.left-8,Y(y)+3);}
  const xs=niceStep(xmax,4);ctx.textAlign='center';for(let r=0;r<=xmax;r+=xs){line(ctx,[{x:X(r),y:plot.top},{x:X(r),y:plot.bottom}],COLORS.grid,.5);ctx.fillText(tickLabel(r,xs),X(r),plot.bottom+17);}
  if(ymin<0&&ymax>0)line(ctx,[{x:plot.left,y:Y(0)},{x:plot.right,y:Y(0)}],'#bfcab2',.8,[3,4]);
  ctx.save();ctx.beginPath();ctx.rect(plot.left,plot.top,plot.right-plot.left,plot.bottom-plot.top);ctx.clip();
  // Fill only the physical radial kinetic-energy gap E - U_eff >= 0.
  ctx.fillStyle='#c8dac044';const samples=600;let start=null,area=[];
  const fillArea=()=>{if(area.length>1){ctx.beginPath();ctx.moveTo(area[0].x,Y(E));area.forEach(p=>ctx.lineTo(p.x,p.y));ctx.lineTo(area.at(-1).x,Y(E));ctx.closePath();ctx.fill();}area=[];};
  const effective=[],actual=[];
  for(let i=1;i<=samples;i++){const r=xmax*i/samples,e=eff(r),u=sim.field.U(r);effective.push({x:X(r),y:Y(e)});actual.push({x:X(r),y:Y(u)});if(e<=E&&e>=ymin&&Number.isFinite(e))area.push({x:X(r),y:Y(e)});else fillArea();}fillArea();
  line(ctx,actual,'#a7ae97',1,[4,4]);line(ctx,effective,COLORS.green,2);line(ctx,[{x:plot.left,y:Y(E)},{x:plot.right,y:Y(E)}],COLORS.orange,1.25,[5,4]);
  const radialE=eff(current.r);if(current.r<=xmax){line(ctx,[{x:X(current.r),y:plot.bottom},{x:X(current.r),y:Y(radialE)}],'#92a783',.8,[2,4]);line(ctx,[{x:X(current.r),y:Y(radialE)},{x:X(current.r),y:Y(E)}],'#789965',2);dot(ctx,X(current.r),Y(radialE),4,COLORS.green,'#fffefa');}
  for(const r of [info.rp,info.ra])if(r>0&&r<xmax)dot(ctx,X(r),Y(E),3.2,COLORS.orange,'#fffefa');ctx.restore();
  ctx.textAlign='right';ctx.fillStyle=COLORS.orange;ctx.font='9px "DM Sans", Arial';const labelY=Math.max(plot.top+11,Math.min(plot.bottom-4,Y(E)-8));ctx.fillText('E = '+compact(E),plot.right-2,labelY);
  ctx.textAlign='left';ctx.fillStyle=COLORS.text;ctx.font='8px "DM Sans", Arial';ctx.fillText('ENERGY',plot.left,13);ctx.textAlign='center';ctx.fillText('SEPARATION  r',plot.left+(plot.right-plot.left)/2,h-5);
  for(const [r,label] of [[info.rp,'rₚ'],[info.ra,'rₐ']])if(r>0&&r<xmax){ctx.fillStyle=COLORS.orange;ctx.font='italic 11px Georgia';ctx.fillText(label,X(r),plot.bottom+29);}
}
surfaces.potential.el.addEventListener('pointermove',e=>{if(!potentialBounds)return;const rect=surfaces.potential.el.getBoundingClientRect(),{plot,xmax,eff}=potentialBounds;const x=e.clientX-rect.left,y=e.clientY-rect.top;if(x<plot.left||x>plot.right||y<plot.top||y>plot.bottom){$('potential-tooltip').hidden=true;return;}const r=(x-plot.left)/(plot.right-plot.left)*xmax;$('potential-tooltip').textContent='r = '+number(r,2)+' · Ueff = '+number(eff(r),3)+' · '+(eff(r)<=sim.E0?'allowed':'forbidden');$('potential-tooltip').hidden=false;});
surfaces.potential.el.addEventListener('pointerleave',()=>$('potential-tooltip').hidden=true);

function timeAxes(s,values,options={}){const {ctx,w,h}=s;clear(s);const p={left:47,right:w-17,top:14,bottom:h-29};let ymin=Math.min(...values),ymax=Math.max(...values);if(options.min!==undefined)ymin=options.min;if(options.max!==undefined)ymax=options.max;if(!Number.isFinite(ymin)||!Number.isFinite(ymax)){ymin=0;ymax=1;}const gap=ymax-ymin;const pad=gap>1e-5?gap*.18:Math.max(Math.abs(ymax)*.12,.1);ymin-=pad;ymax+=pad;
  const t0=history[0]?.t||0,t1=Math.max(t0+10,history.at(-1)?.t||0),X=t=>p.left+(t-t0)/(t1-t0)*(p.right-p.left),Y=v=>p.bottom-(v-ymin)/(ymax-ymin)*(p.bottom-p.top);
  ctx.font='8px "DM Sans", Arial';ctx.fillStyle=COLORS.text;ctx.textAlign='right';const step=niceStep(ymax-ymin,3);for(let y=Math.ceil(ymin/step)*step;y<=ymax;y+=step){line(ctx,[{x:p.left,y:Y(y)},{x:p.right,y:Y(y)}],COLORS.grid,.7);ctx.fillText(tickLabel(y,step),p.left-8,Y(y)+3);}const tstep=niceStep(t1-t0,5);ctx.textAlign='center';for(let t=Math.ceil(t0/tstep)*tstep;t<=t1+1e-9;t+=tstep){ctx.fillText(tickLabel(t,tstep),X(t),p.bottom+16);}ctx.textAlign='right';ctx.fillStyle='#a1aa94';ctx.fillText('t',w-4,h-13);return {p,X,Y,ymin,ymax,t0,t1};}
function drawEnergy(){const s=surfaces.energy;if(!s.w||!sim)return;const {ctx}=s,axes=timeAxes(s,history.flatMap(p=>[p.E,p.U,p.K]));ctx.save();ctx.beginPath();ctx.rect(axes.p.left,axes.p.top,axes.p.right-axes.p.left,axes.p.bottom-axes.p.top);ctx.clip();for(const [key,color] of [['U',COLORS.gray],['K',COLORS.orange],['E',COLORS.green]]){line(ctx,history.map(p=>({x:axes.X(p.t),y:axes.Y(p[key])})),color,key==='E'?1.8:1.35);const last=history.at(-1);if(last)dot(ctx,axes.X(last.t),axes.Y(last[key]),2.2,color);}ctx.restore();if(history.length<3){ctx.font='9px "DM Sans", Arial';ctx.textAlign='center';ctx.fillStyle='#a1aa94';ctx.fillText('Launch to trace the energy exchange',s.w*.56,s.h*.48);}}
function drawEcc(){const s=surfaces.ecc;if(!s.w||!sim)return;const key=info.kepler?'e':'r',values=history.map(p=>p[key]),options=info.kepler?{min:0,max:Math.max(1.12,info.e*1.2)}:{};const {ctx}=s,axes=timeAxes(s,values,options);
  if(info.kepler){ctx.font='8px "DM Sans", Arial';for(const [e,label] of [[0,'circle'],[1,'escape']]){const y=axes.Y(e);line(ctx,[{x:axes.p.left,y},{x:axes.p.right,y}],'#c8d1bd',.7,[3,4]);ctx.fillStyle='#a1aa94';ctx.textAlign='right';ctx.fillText(label,axes.p.right-4,y-5);}}
  const points=history.map(p=>({x:axes.X(p.t),y:axes.Y(p[key])}));ctx.save();ctx.beginPath();ctx.rect(axes.p.left,axes.p.top,axes.p.right-axes.p.left,axes.p.bottom-axes.p.top);ctx.clip();if(points.length>1){ctx.beginPath();ctx.moveTo(points[0].x,axes.p.bottom);points.forEach(p=>ctx.lineTo(p.x,p.y));ctx.lineTo(points.at(-1).x,axes.p.bottom);ctx.closePath();ctx.fillStyle='#dce6d12c';ctx.fill();}line(ctx,points,COLORS.green,1.6);if(points.length)dot(ctx,points.at(-1).x,points.at(-1).y,3,COLORS.green);ctx.restore();
  if(history.length<3){ctx.textAlign='center';ctx.fillStyle='#a1aa94';ctx.font='9px "DM Sans", Arial';ctx.fillText('Launch to record '+(info.kepler?'eccentricity':'separation'),s.w*.57,s.h*.5);}
}
function drawAll(){if(currentView!=='playground'||!sim)return;drawOrbit();drawPotential();drawEnergy();drawEcc();plotDirty=false;}

surfaces.orbit.el.addEventListener('pointerdown',e=>{const rect=surfaces.orbit.el.getBoundingClientRect(),b=sim.bodies().secondary,p=screen(b.x,b.y),x=e.clientX-rect.left,y=e.clientY-rect.top;if(Math.hypot(x-p.x,y-p.y)>28)return;e.preventDefault();running=false;drag={startX:x,startY:y,moved:false,savedScale:camera.scale,old:{...config}};surfaces.orbit.el.setPointerCapture(e.pointerId);reset({fit:false});autoFit=false;updateTransport();});
surfaces.orbit.el.addEventListener('pointermove',e=>{if(!drag)return;const rect=surfaces.orbit.el.getBoundingClientRect(),dx=e.clientX-rect.left-drag.startX,dy=e.clientY-rect.top-drag.startY;if(Math.hypot(dx,dy)<4&&!drag.moved)return;drag.moved=true;config.speed=Math.min(30,Math.hypot(dx,dy)/(drag.savedScale*.9));config.angle=Math.atan2(-dy,dx)*180/Math.PI;reset({fit:false});});
function endDrag(){if(!drag)return;if(drag.moved)toast('Launch aimed. Press play or Launch experiment.');else {config=drag.old;reset({fit:false});}drag=null;drawOrbit();}
surfaces.orbit.el.addEventListener('pointerup',endDrag);surfaces.orbit.el.addEventListener('pointercancel',()=>{if(drag){config=drag.old;drag=null;reset({fit:false});}});
surfaces.orbit.el.addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();$('play-pause').click();}if(e.key==='ArrowRight'){e.preventDefault();$('step').click();}});

let uiCounter=0;
function animate(timestamp){const dt=lastFrame?Math.min((timestamp-lastFrame)/1000,.04):0;lastFrame=timestamp;if(running&&currentView==='playground'&&!document.hidden){sim.advance(dt*rate);if(sim.t-lastSample>.045)sample();if(sim.stopped){running=false;sample();updateTransport();}drawOrbit();uiCounter++;if(uiCounter%4===0){updateInfo();if(plotDirty){drawPotential();drawEnergy();drawEcc();plotDirty=false;}}}requestAnimationFrame(animate);}
document.addEventListener('visibilitychange',()=>lastFrame=0);

function readSetup(params) {
  const setup = {...DEFAULTS};
  for (const [id, key] of pairs) {
    if (!params.has(key)) continue;
    const field = $(id + '-number');
    const value = Number(params.get(key));
    if (!Number.isFinite(value) || value < +field.min || value > +field.max) {
      throw new Error('Invalid ' + key);
    }
    setup[key] = value;
  }
  const potential = params.get('potential');
  if (![...$('potential').options].some(option => option.value === potential)) {
    throw new Error('Unknown potential');
  }
  setup.potential = potential;
  if (potential === 'custom') {
    const expression = params.get('expression');
    if (!expression || expression.length > 512) throw new Error('Invalid expression');
    setup.expression = expression;
  }
  return setup;
}

$('share').addEventListener('click', async () => {
  const url = new URL(location.pathname, location.origin);
  for (const [, key] of pairs) url.searchParams.set(key, config[key]);
  url.searchParams.set('potential', config.potential);
  if (config.potential === 'custom') {
    if (config.expression.length > 512) return toast('Use 512 characters or fewer to share a formula.');
    url.searchParams.set('expression', config.expression);
  }
  try {
    await navigator.clipboard.writeText(url.href);
    toast('Link copied. Opens at t = 0.');
  } catch {
    window.prompt('Copy the link to these initial conditions', url.href);
  }
});

Object.values(surfaces).forEach(resizeSurface);
const params = new URLSearchParams(location.search);
let restored = false;
if (params.has('potential')) {
  try {
    config = readSetup(params);
    restored = reset();
  } catch {
    restored = false;
  }
  if (!restored) toast('Invalid setup. Loaded the default ellipse.');
}
if (!restored) {
  config = {...DEFAULTS};
  reset({play: !matchMedia('(prefers-reduced-motion: reduce)').matches});
}
selectPreset(restored ? '' : 'ellipse');
showView();
requestAnimationFrame(animate);
