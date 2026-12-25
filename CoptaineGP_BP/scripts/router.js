// Pure navigation engine. No Minecraft imports: also exercised by Node tests.
export const clamp = (v,a,b) => Math.max(a,Math.min(v,b));
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const EPS=1e-7;
export function pointAt(edge,t) {
  const d=clamp(t,0,1)*edge.length;
  let i=0;
  while(i<edge.path.length-2 && edge.cumulative[i+1]<d)i++;
  const a=edge.path[i],b=edge.path[i+1];
  const f=clamp((d-edge.cumulative[i])/(edge.cumulative[i+1]-edge.cumulative[i]),0,1);
  const p={x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f};
  if(Number.isFinite(a.y)&&Number.isFinite(b.y))p.y=a.y+(b.y-a.y)*f;
  return p;
}
export function project(edge,p,from=0,to=1,levelTolerance=Infinity) {
  let best=null;
  const lo=Math.min(from,to),hi=Math.max(from,to);
  for(let i=0;i<edge.path.length-1;i++){
    const a=edge.path[i],b=edge.path[i+1],dx=b.x-a.x,dz=b.z-a.z;
    const seg=edge.cumulative[i+1]-edge.cumulative[i];
    const lower=clamp((lo*edge.length-edge.cumulative[i])/seg,0,1);
    const upper=clamp((hi*edge.length-edge.cumulative[i])/seg,0,1);
    if(edge.cumulative[i+1]<lo*edge.length-EPS||edge.cumulative[i]>hi*edge.length+EPS)continue;
    const f=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz),lower,upper);
    const q={x:a.x+dx*f,z:a.z+dz*f};
    let vertical=0;
    if(Number.isFinite(a.y)&&Number.isFinite(b.y)&&Number.isFinite(p.y)){
      q.y=a.y+(b.y-a.y)*f;vertical=Math.abs(q.y-p.y);
      if(vertical>levelTolerance)continue;
    }
    const planar=distance(p,q),score=Math.hypot(planar,vertical);
    const result={point:q,t:(edge.cumulative[i]+seg*f)/edge.length,distance:planar,score,edge:edge.index};
    if(!best||score<best.score-EPS)best=result;
  }
  return best;
}
export function createNetwork(data) {
  const nodes=new Map(data.nodes.map(n=>[n.id,n]));
  const adjacency=new Map(data.nodes.map(n=>[n.id,[]]));
  const edges=data.edges.map((e,index)=>{
    const path=e.path??[nodes.get(e.from),nodes.get(e.to)];
    const cumulative=[0];
    for(let i=1;i<path.length;i++)cumulative.push(cumulative[i-1]+distance(path[i-1],path[i]));
    const xs=path.map(p=>p.x),zs=path.map(p=>p.z);
    const edge={...e,index,path,cumulative,length:cumulative.at(-1),
      minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
    if(!(edge.length>0))throw Error(`Rua sem comprimento: ${e.id}`);
    adjacency.get(e.from).push({node:e.to,edge:index,reverse:false});
    adjacency.get(e.to).push({node:e.from,edge:index,reverse:true});
    return edge;
  });
  return {nodes,edges,adjacency};
}
// Distância mínima possível até a rua: descarta ruas distantes sem percorrer seus trechos.
const boxDistance=(e,p)=>Math.hypot(Math.max(e.minX-p.x,0,p.x-e.maxX),Math.max(e.minZ-p.z,0,p.z-e.maxZ));
const allowed=(e,mode)=>(e.modes??['car','walk']).includes(mode);
const reversible=(e,mode)=>!e.oneWay||(mode==='walk'&&!e.walkOneWay);
export function nearestRoad(net,p,mode='car',maxDistance=32,levelTolerance=12){
  let best=null;
  for(const edge of net.edges){
    if(!allowed(edge,mode)||boxDistance(edge,p)>Math.min(maxDistance,best?.score??Infinity))continue;
    const q=project(edge,p,0,1,levelTolerance);
    if(q&&q.distance<=maxDistance&&(!best||q.score<best.score-EPS))best=q;
  }
  return best;
}
class Heap{
  a=[];
  push(v){let i=this.a.length;this.a.push(v);while(i){const p=(i-1)>>1;if(this.a[p].f<=v.f)break;this.a[i]=this.a[p];i=p;}this.a[i]=v;}
  pop(){if(!this.a.length)return null;const r=this.a[0],v=this.a.pop();if(this.a.length){let i=0;while(i*2+1<this.a.length){let c=i*2+1;if(c+1<this.a.length&&this.a[c+1].f<this.a[c].f)c++;if(this.a[c].f>=v.f)break;this.a[i]=this.a[c];i=c;}this.a[i]=v;}return r;}
}
// Virtual start/end on road segments avoid cutting across buildings to a junction.
export function findRoute(net,start,target,mode='car',options={}){
  const a=nearestRoad(net,start,mode,options.maxSnapDistance??32,options.levelTolerance??12);
  if(!a)return {error:'START_TOO_FAR'};
  const b=nearestRoad(net,target,mode,options.maxSnapDistance??32,options.levelTolerance??12);
  if(!b)return {error:'TARGET_TOO_FAR'};
  const ea=net.edges[a.edge],eb=net.edges[b.edge];
  const goal='\u0000goal',cost=new Map(),came=new Map(),queue=new Heap();
  const offer=(node,g,prev,leg)=>{
    if(g>=(cost.get(node)??Infinity)-EPS)return;
    cost.set(node,g);came.set(node,{prev,leg});
    queue.push({node,g,f:g+(node===goal?0:distance(net.nodes.get(node),b.point))});
  };
  offer(ea.to,(1-a.t)*ea.length,null,{edge:a.edge,from:a.t,to:1});
  if(reversible(ea,mode))offer(ea.from,a.t*ea.length,null,{edge:a.edge,from:a.t,to:0});
  // Even a one-way road can be entered/exited at its exact endpoint.
  if(a.t<EPS)offer(ea.from,0,null,null);
  if(a.edge===b.edge&&(b.t>=a.t-EPS||reversible(ea,mode)))
    offer(goal,Math.abs(b.t-a.t)*ea.length,null,{edge:a.edge,from:a.t,to:b.t});
  let current;
  while((current=queue.pop())){
    const {node,g}=current;
    if(g>(cost.get(node)??Infinity)+EPS)continue;
    if(node===goal){
      const legs=[];let n=goal;
      while(n!==null){const c=came.get(n);if(c.leg&&Math.abs(c.leg.to-c.leg.from)>EPS)legs.push(c.leg);n=c.prev;}
      legs.reverse();
      return {legs,length:g,start:a,target:b,mode,edgeCount:net.edges.length};
    }
    if(node===eb.from)offer(goal,g+b.t*eb.length,node,{edge:b.edge,from:0,to:b.t});
    if(node===eb.to&&(reversible(eb,mode)||b.t>1-EPS))
      offer(goal,g+(1-b.t)*eb.length,node,{edge:b.edge,from:1,to:b.t});
    for(const link of net.adjacency.get(node)){
      const e=net.edges[link.edge];
      if(!allowed(e,mode)||(link.reverse&&!reversible(e,mode)))continue;
      offer(link.node,g+e.length,node,{edge:e.index,from:link.reverse?1:0,to:link.reverse?0:1});
    }
  }
  return {error:'NO_ROUTE'};
}
const AHEAD=160;
export function locateProgress(net,route,position,startIndex=0,levelTolerance=12,accept=12){
  // Normalmente o jogador está logo à frente do último ponto; o resto da rota só
  // é examinado se ele não for encontrado ali.
  let best=null,i=startIndex,travelled=0;
  const scan=stop=>{
    for(;i<route.legs.length&&travelled<stop;i++){
      const leg=route.legs[i],edge=net.edges[leg.edge];
      travelled+=Math.abs(leg.to-leg.from)*edge.length;
      if(best&&boxDistance(edge,position)>best.score)continue;
      const q=project(edge,position,leg.from,leg.to,levelTolerance);
      if(q&&(!best||q.score<best.score-0.05))best={...q,index:i};
    }
  };
  scan(AHEAD);
  if(!best||best.distance>accept)scan(Infinity);
  if(!best)return null;
  const leg=route.legs[best.index],start=route.line.starts[best.index];
  const s=start+Math.abs(best.t-leg.from)*net.edges[leg.edge].length;
  return {...best,s,remaining:route.line.total-s};
}
