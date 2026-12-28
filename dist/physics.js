// Exact two-body reduction. Distances, masses and time use normalized units.
export const DEFAULTS = {M:12,m:1,r0:4.5,speed:1.35,angle:90,k:1,n:-1,potential:'gravity',expression:'-k*(M+m)/r + 0.02*r^2'};
export const TAU = 2*Math.PI;

// A small expression parser: no eval, property access or executable JavaScript.
// Dual numbers carry the analytic first derivative through the expression tree.
export function compilePotential(expression) {
  if (expression.length > 250) throw Error('Keep the expression under 250 characters.');
  const tokens = expression.match(/\d*\.?\d+(?:[eE][+-]?\d+)?|[A-Za-z]+|[()+\-*/^,]|\S/g) || [];
  let pos=0, depth=0;
  const allowed = new Set(['r','k','M','m','mu','pi','e']);
  const functions = new Set(['sqrt','log','exp','sin','cos','abs']);
  const constant = a => () => [a,0];
  function atom() {
    if (++depth>45) throw Error('Expression is too deeply nested.');
    const t=tokens[pos++];let node;
    if (t === '(') {node=sum();if(tokens[pos++]!==')')throw Error('Missing closing parenthesis.');}
    else if (t && /^\d*\.?\d/.test(t)) {const v=Number(t);if(!Number.isFinite(v))throw Error('Number is too large.');node=constant(v);}
    else if (allowed.has(t)) node=vars => [vars[t] ?? (t==='pi'?Math.PI:Math.E),t==='r'?1:0];
    else if (functions.has(t)) {
      if(tokens[pos++]!=='(')throw Error('Use '+t+'(r).');
      const a=sum();if(tokens[pos++]!==')')throw Error('Missing closing parenthesis.');
      node=vars=>{const [v,d]=a(vars);switch(t){
        case 'sqrt':return [Math.sqrt(v),d/(2*Math.sqrt(v))];
        case 'log':return [Math.log(v),d/v];
        case 'exp':return [Math.exp(v),Math.exp(v)*d];
        case 'sin':return [Math.sin(v),Math.cos(v)*d];
        case 'cos':return [Math.cos(v),-Math.sin(v)*d];
        case 'abs':return [Math.abs(v),Math.sign(v)*d];
      }};
    } else throw Error('Use numbers, r, k, M, m, mu, + − * / ^ and supported functions.');
    --depth;return node;
  }
  function power(){let a=atom();if(tokens[pos]==='^'){pos++;const b=unary();const left=a;a=vars=>{const [x,dx]=left(vars),[y,dy]=b(vars);const v=x**y;return [v,dy===0?y*x**(y-1)*dx:v*(dy*Math.log(x)+y*dx/x)];};}return a;}
  function unary(){if(tokens[pos]==='+'){pos++;return unary();}if(tokens[pos]==='-'){pos++;const a=unary();return vars=>{const [v,d]=a(vars);return [-v,-d];};}return power();}
  function product(){let a=unary();while(tokens[pos]==='*'||tokens[pos]==='/'){const op=tokens[pos++],left=a,b=unary();a=vars=>{const [x,dx]=left(vars),[y,dy]=b(vars);return op==='*'?[x*y,dx*y+x*dy]:[x/y,(dx*y-x*dy)/(y*y)];};}return a;}
  function sum(){let a=product();while(tokens[pos]==='+'||tokens[pos]==='-'){const op=tokens[pos++],left=a,b=product();a=vars=>{const [x,dx]=left(vars),[y,dy]=b(vars);return op==='+'?[x+y,dx+dy]:[x-y,dx-dy];};}return a;}
  const result=sum();if(pos!==tokens.length)throw Error('Unexpected symbol. Use * for multiplication, for example 0.02*r^2.');
  return result;
}

export function makeField(config) {
  const c={...DEFAULTS,...config};const mu=c.M*c.m/(c.M+c.m);
  let pair;
  switch(c.potential) {
    case 'gravity':pair=r=>[-c.k*(c.M+c.m)/r,c.k*(c.M+c.m)/(r*r)];break;
    case 'harmonic':pair=r=>[0.5*c.k*r*r,c.k*r];break;
    case 'power':pair=r=>Math.abs(c.n)<1e-9?[c.k*Math.log(r),c.k/r]:[c.k*r**c.n/c.n,c.k*r**(c.n-1)];break;
    case 'custom': {const compiled=compilePotential(c.expression);pair=r=>compiled({r,k:c.k,M:c.M,m:c.m,mu});break;}
    default:throw Error('Unknown potential.');
  }
  return {mu,phi:r=>pair(r)[0],dphi:r=>pair(r)[1],U:r=>mu*pair(r)[0],pair};
}

export class Simulation {
  constructor(config=DEFAULTS) {
    this.c={...DEFAULTS,...config};this.field=makeField(this.c);this.mu=this.field.mu;
    const a=this.c.angle*Math.PI/180;
    this.x=this.c.r0;this.y=0;this.vx=this.c.speed*Math.cos(a);this.vy=this.c.speed*Math.sin(a);
    this.t=0;this.stopped='';this.L0=this.mu*(this.x*this.vy-this.y*this.vx);
    const initial=this.metrics();this.E0=initial.E;this.energyScale=Math.max(initial.K,Math.abs(initial.U),1e-8);
    if(!Number.isFinite(initial.E)||!Number.isFinite(this.field.dphi(this.c.r0)))throw Error('The potential or force is not finite at the launch radius.');
  }
  metrics() {
    const r=Math.hypot(this.x,this.y),v2=this.vx**2+this.vy**2;
    const K=0.5*this.mu*v2,U=this.field.U(r),E=K+U;
    const L=this.mu*(this.x*this.vy-this.y*this.vx),vr=(this.x*this.vx+this.y*this.vy)/r;
    let e=null,ex=0,ey=0;
    if(this.c.potential==='gravity') {
      const gamma=this.c.k*(this.c.M+this.c.m),dot=this.x*this.vx+this.y*this.vy;
      ex=((v2-gamma/r)*this.x-dot*this.vx)/gamma;ey=((v2-gamma/r)*this.y-dot*this.vy)/gamma;
      e=Math.hypot(ex,ey);
    }
    return {r,K,U,E,L,vr,e,ex,ey,drift:this.E0===undefined?0:(E-this.E0)/this.energyScale};
  }
  acceleration(x,y) {
    const r=Math.hypot(x,y),f=-this.field.dphi(Math.max(r,1e-12))/Math.max(r,1e-12);
    return [f*x,f*y];
  }
  step(dt) {
    if(this.stopped)return 0;
    const [ax,ay]=this.acceleration(this.x,this.y);
    const x=this.x+this.vx*dt+0.5*ax*dt*dt,y=this.y+this.vy*dt+0.5*ay*dt*dt,r=Math.hypot(x,y);
    if(r<0.025 && this.c.potential!=='harmonic') {this.stopped='Close approach: integration stopped at r < 0.025. Relaunch with more tangential speed.';return 0;}
    if(r>500) {this.stopped='The bodies have left the simulation range (r > 500). Reset or try a bound orbit.';return 0;}
    const [bx,by]=this.acceleration(x,y);
    if(![x,y,bx,by].every(Number.isFinite)){this.stopped='The chosen potential is undefined here. Adjust the expression or launch conditions.';return 0;}
    this.vx+=0.5*(ax+bx)*dt;this.vy+=0.5*(ay+by)*dt;this.x=x;this.y=y;this.t+=dt;
    if(Math.abs(this.metrics().drift)>0.01){this.stopped='Numerical error exceeded 1%. Reset and use a less extreme launch or potential.';}
    return dt;
  }
  advance(duration) {
    let remaining=duration,steps=0;
    while(remaining>1e-10&&!this.stopped&&steps++<12000) {
      const r=Math.hypot(this.x,this.y),v=Math.hypot(this.vx,this.vy),a=Math.abs(this.field.dphi(r));
      const dt=Math.min(0.003,remaining,0.018*Math.sqrt(r/Math.max(a,1e-9)),0.025*r/Math.max(v,1e-9));
      remaining-=this.step(dt);
    }
  }
  bodies() {
    const sum=this.c.M+this.c.m;
    return {primary:{x:-this.c.m/sum*this.x,y:-this.c.m/sum*this.y},secondary:{x:this.c.M/sum*this.x,y:this.c.M/sum*this.y}};
  }
}

export function circularSpeed(config) {
  const f=makeField(config),v2=config.r0*f.dphi(config.r0);
  return v2>0&&Number.isFinite(v2)?Math.sqrt(v2):null;
}

export function orbitInfo(sim) {
  const m=sim.metrics(),{c,mu,L0,E0,field}=sim;
  if(c.potential==='gravity') {
    const alpha=c.k*c.M*c.m,gamma=c.k*(c.M+c.m),e=m.e,p=L0*L0/(mu*alpha);
    const radial=Math.abs(L0)<1e-8;
    const rp=radial?0:p/(1+e),ra=E0<0?(radial?-alpha/E0:p/Math.max(1-e,1e-12)):Infinity;
    const a=E0<0?-alpha/(2*E0):null,period=a?TAU*Math.sqrt(a**3/gamma):null;
    const kind=radial?'Radial motion':e<0.001?'Circular orbit':Math.abs(E0)/sim.energyScale<1e-8?'Parabolic escape':E0<0?'Elliptical orbit':'Hyperbolic escape';
    return {e,p,rp,ra,a,period,kind,circularRadius:L0*L0/(mu*alpha),label:'Eccentricity',symbol:'e',kepler:true};
  }
  const eff=r=>field.U(r)+L0*L0/(2*mu*r*r),roots=[];
  let previousR=0.0001,previous=eff(previousR)-E0;
  for(let i=1;i<=1800;i++) {
    const r=0.0001*Math.exp(i/1800*Math.log(1e8)),y=eff(r)-E0;
    if(Number.isFinite(y)&&Number.isFinite(previous)&&y*previous<0) {
      let lo=previousR,hi=r;
      for(let j=0;j<50;j++){const mid=(lo+hi)/2;if((eff(lo)-E0)*(eff(mid)-E0)<=0)hi=mid;else lo=mid;}
      roots.push((lo+hi)/2);
    }
    previousR=r;previous=y;
  }
  const vc=circularSpeed(c),radialSpeed=c.speed*Math.cos(c.angle*Math.PI/180);
  if(vc!==null&&Math.abs(c.speed-vc)<1e-8&&Math.abs(radialSpeed)<1e-8)return {rp:c.r0,ra:c.r0,e:0,kind:'Circular orbit',kepler:false,label:'Radial eccentricity',symbol:'eᵣ'};
  let rp=0,ra=Infinity;
  for(const root of roots){
    // A root at launch can be the outer turn. Do not also count it as the inner turn.
    if(root<c.r0*(1-1e-7))rp=root;
    else if(root>c.r0*(1+1e-7)){ra=root;break;}
  }
  // When the launch lies exactly at a turning point, inspect which side is allowed.
  if(Math.abs(eff(c.r0)-E0)<1e-8*sim.energyScale) {
    const near=1e-5;
    if(eff(c.r0*(1-near))>E0)rp=c.r0;
    if(eff(c.r0*(1+near))>E0)ra=c.r0;
  }
  const e=Number.isFinite(ra)?(ra-rp)/(ra+rp):null;
  return {rp,ra,e,kind:Number.isFinite(ra)?'Bound central orbit':'Open / unconfined orbit',kepler:false,label:'Radial eccentricity',symbol:'eᵣ'};
}

export function conicPoints(sim,info,maxRadius=50) {
  if(!info.kepler||info.p<1e-8)return [];
  const m=sim.metrics(),orientation=Math.atan2(m.ey,m.ex),points=[];
  const bound=info.e<1;
  const limit=bound?Math.PI:Math.acos(Math.max(-1,Math.min(1,(info.p/maxRadius-1)/info.e)));
  for(let i=0;i<=700;i++) {
    const f=-limit+2*limit*i/700,den=1+info.e*Math.cos(f),r=info.p/den;
    if(r>0&&r<=maxRadius*1.01)points.push({x:r*Math.cos(f+orientation),y:r*Math.sin(f+orientation)});
  }
  return points;
}
