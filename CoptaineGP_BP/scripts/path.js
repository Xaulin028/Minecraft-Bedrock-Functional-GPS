// Traçado visual da rota: junta as ruas, suaviza cruzamentos/curvas e escolhe
// os poucos pontos que o minimapa precisa desenhar. Sem imports do Minecraft.
import {clamp,distance,pointAt} from './router.js';

export const POINTS=26;            // pontos enviados ao cliente (25 segmentos)
export const NEAR_REACH=128;       // alcance da janela precisa, em blocos
export const ANCHOR_GRID=32;       // passo da âncora da janela precisa
const STAIR_TOLERANCE=1.1;         // "escadinha" de 1 bloco vinda da máscara de ruas
const JOIN_RADII=[18,14,11,8,5];   // raios tentados em cada cruzamento
const STRAIGHT_DEVIATION=7,TURN_DEVIATION=4.5;

function offLine(p,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
  const f=l>0?clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/l,0,1):0;
  return Math.hypot(p.x-a.x-dx*f,p.z-a.z-dz*f);
}
function simplify(pts,tolerance){
  if(pts.length<3)return pts.slice();
  const keep=new Uint8Array(pts.length);keep[0]=keep[pts.length-1]=1;
  const stack=[[0,pts.length-1]];
  while(stack.length){
    const [i,j]=stack.pop();let worst=tolerance,at=-1;
    for(let k=i+1;k<j;k++){const d=offLine(pts[k],pts[i],pts[j]);if(d>worst){worst=d;at=k;}}
    if(at>0){keep[at]=1;stack.push([i,at],[at,j]);}
  }
  return pts.filter((_,i)=>keep[i]);
}
// s = distância percorrida na rota original; continua crescente após suavizar.
function indexAt(line,s){
  let lo=0,hi=line.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(line[m].s<=s)lo=m;else hi=m;}
  return lo;
}
export function sample(line,s){
  if(line.length<2)return {...line[0],s};
  const i=indexAt(line,s),a=line[i],b=line[i+1],f=b.s>a.s?clamp((s-a.s)/(b.s-a.s),0,1):0;
  return {x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,s};
}
// Cada rua é simplificada uma vez só e fica guardada na própria rua.
function edgeLine(edge){
  return edge.line??=simplify(edge.path.map((p,i)=>({x:p.x,z:p.z,s:edge.cumulative[i]})),STAIR_TOLERANCE);
}
function legLine(net,leg,start){
  const edge=net.edges[leg.edge],forward=leg.to>=leg.from,line=edgeLine(edge);
  const from=leg.from*edge.length,to=leg.to*edge.length,lo=Math.min(from,to),hi=Math.max(from,to);
  const inner=line.filter(p=>p.s>lo+0.01&&p.s<hi-0.01);if(!forward)inner.reverse();
  return [{...pointAt(edge,leg.from),s:from},...inner,{...pointAt(edge,leg.to),s:to}]
    .map(p=>({x:p.x,z:p.z,s:start+Math.abs(p.s-from)}));
}
// Curva de Hermite entre dois cortes: em frente vira reta, em esquina vira arco.
function join(line,s0,s1,total){
  const a=sample(line,s0),b=sample(line,s1);
  const p=sample(line,Math.max(0,s0-6)),q=sample(line,Math.min(total,s1+6));
  const unit=(u,v)=>{const l=distance(u,v);return l>0.01?{x:(v.x-u.x)/l,z:(v.z-u.z)/l}:null;};
  const chord=unit(a,b);if(!chord)return null;
  const ta=unit(p,a)??chord,tb=unit(b,q)??chord,turn=ta.x*tb.x+ta.z*tb.z;
  if(turn<-0.5)return null; // retorno: manter a rua como ela é
  const span=distance(a,b),n=clamp(Math.ceil(span/3),2,12),curve=[];
  for(let i=0;i<=n;i++){
    const t=i/n,u=1-t,h0=u*u*(1+2*t),h1=t*t*(3-2*t),g0=t*u*u*span,g1=-t*t*u*span;
    curve.push({x:h0*a.x+h1*b.x+g0*ta.x+g1*tb.x,z:h0*a.z+h1*b.z+g0*ta.z+g1*tb.z,s:s0+(s1-s0)*t});
  }
  const limit=turn>0.75?STRAIGHT_DEVIATION:TURN_DEVIATION;
  for(let i=indexAt(line,s0)+1;i<line.length&&line[i].s<s1;i++){
    let best=Infinity;
    for(let k=1;k<curve.length;k++)best=Math.min(best,offLine(line[i],curve[k-1],curve[k]));
    if(best>limit)return null;
  }
  return curve;
}
function smoothJoins(line,joints,total){
  const groups=[];
  for(const s of joints){const g=groups.at(-1);if(g&&s-g.at(-1)<14)g.push(s);else groups.push([s]);}
  const cuts=[];
  const attempt=(first,last,before,after)=>{
    for(const r of JOIN_RADII){
      const s0=Math.max(before,first-r),s1=Math.min(after,last+r);
      if(first-s0<1||s1-last<1)continue;
      const curve=join(line,s0,s1,total);
      if(curve){cuts.push({s0,s1,curve});return true;}
    }
    return false;
  };
  groups.forEach((g,i)=>{
    const before=i?(groups[i-1].at(-1)+g[0])/2:0,after=i<groups.length-1?(g.at(-1)+groups[i+1][0])/2:total;
    if(attempt(g[0],g.at(-1),before,after)||g.length===1)return;
    g.forEach((s,k)=>attempt(s,s,k?(g[k-1]+s)/2:before,k<g.length-1?(s+g[k+1])/2:after));
  });
  const out=[];let i=0;
  for(const c of cuts){
    while(i<line.length&&line[i].s<c.s0-0.01)out.push(line[i++]);
    out.push(...c.curve);
    while(i<line.length&&line[i].s<=c.s1+0.01)i++;
  }
  while(i<line.length)out.push(line[i++]);
  return out;
}
function roundCorners(line){
  const out=[line[0]];
  for(let i=1;i<line.length-1;i++){
    const a=line[i-1],p=line[i],b=line[i+1],la=distance(a,p),lb=distance(p,b);
    if(la<0.05||lb<0.05)continue;
    const cos=((p.x-a.x)*(b.x-p.x)+(p.z-a.z)*(b.z-p.z))/(la*lb);
    if(cos>0.985||cos<-0.8){out.push(p);continue;}
    const fa=Math.min(7,la*0.48)/la,fb=Math.min(7,lb*0.48)/lb;
    const u={x:p.x+(a.x-p.x)*fa,z:p.z+(a.z-p.z)*fa,s:p.s+(a.s-p.s)*fa};
    const v={x:p.x+(b.x-p.x)*fb,z:p.z+(b.z-p.z)*fb,s:p.s+(b.s-p.s)*fb};
    const n=cos>0.8?2:cos>0.3?3:5;
    for(let k=0;k<=n;k++){
      const t=k/n,w=1-t,c0=w*w,c1=2*w*t,c2=t*t;
      out.push({x:c0*u.x+c1*p.x+c2*v.x,z:c0*u.z+c1*p.z+c2*v.z,s:c0*u.s+c1*p.s+c2*v.s});
    }
  }
  out.push(line.at(-1));
  return out;
}
export function buildLine(net,route){
  const line=[],joints=[],starts=[];let s=0;
  for(const leg of route.legs){
    starts.push(s);
    if(s>0)joints.push(s);
    const pts=legLine(net,leg,s);
    line.push(...(line.length?pts.slice(1):pts));
    s+=Math.abs(leg.to-leg.from)*net.edges[leg.edge].length;
  }
  if(!line.length)return {points:[],starts,total:0};
  return {points:simplify(roundCorners(smoothJoins(line,joints,s)),0.12),starts,total:s};
}

// ---- Codificação: um inteiro por ponto -------------------------------------
// >= 0: janela de ±128 blocos em volta da âncora, passo de 1/4 de bloco.
//  < 0: posição no mapa inteiro (1024x1024), usada só longe do jogador.
export function anchorFor(p,map){
  const cols=Math.floor(map.spanX/ANCHOR_GRID)+1,rows=Math.floor(map.spanZ/ANCHOR_GRID)+1;
  const col=clamp(Math.round((p.x-map.originX)/ANCHOR_GRID),0,cols-1),row=clamp(Math.round((p.z-map.originZ)/ANCHOR_GRID),0,rows-1);
  return {code:col+1024*row,x:map.originX+col*ANCHOR_GRID,z:map.originZ+row*ANCHOR_GRID};
}
export function encodePoint(p,anchor,map){
  const nx=Math.round((p.x-anchor.x+NEAR_REACH)*4),nz=Math.round((p.z-anchor.z+NEAR_REACH)*4);
  if(nx>=0&&nx<1024&&nz>=0&&nz<1024)return nx+1024*nz;
  const fx=Math.round(clamp((p.x-map.originX)/map.spanX,0,1)*1023),fz=Math.round(clamp((p.z-map.originZ)/map.spanZ,0,1)*1023);
  return -1-(fx+1024*fz);
}
export function decodePoint(code,anchor,map){
  if(code>=0)return {x:anchor.x-NEAR_REACH+(code%1024)/4,z:anchor.z-NEAR_REACH+Math.floor(code/1024)/4};
  const c=-1-code;return {x:map.originX+(c%1024)/1023*map.spanX,z:map.originZ+Math.floor(c/1024)/1023*map.spanZ};
}
// Detalhe total perto do jogador; mais longe, só o que apareceria com zoom afastado.
export function chooseWindow(points,s,center){
  const head=sample(points,s),rest=[head];
  for(let i=indexAt(points,s)+1;i<points.length;i++)if(points[i].s>s+0.01)rest.push(points[i]);
  if(rest.length<=2)return rest;
  const allow=rest.map(p=>0.3+0.02*Math.max(0,distance(p,center)-100));
  const measure=(i,j)=>{
    const a=rest[i],b=rest[j],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;let worst=0,at=-1;
    for(let k=i+1;k<j;k++){
      const px=rest[k].x-a.x,pz=rest[k].z-a.z,f=l>0?clamp((px*dx+pz*dz)/l,0,1):0;
      const ex=px-dx*f,ez=pz-dz*f,e=Math.sqrt(ex*ex+ez*ez)/allow[k];
      if(e>worst){worst=e;at=k;}
    }
    return {i,j,worst,at};
  };
  const spans=[measure(0,rest.length-1)];
  while(spans.length<POINTS-1){
    let k=0;for(let i=1;i<spans.length;i++)if(spans[i].worst>spans[k].worst)k=i;
    const w=spans[k];if(w.worst<=1)break;
    spans.splice(k,1,measure(w.i,w.at),measure(w.at,w.j));
  }
  return [head,...spans.map(w=>rest[w.j])];
}
