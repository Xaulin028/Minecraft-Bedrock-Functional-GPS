// Um único estado coerente por atualização: âncora + 26 pontos, sem páginas.
import {POINTS,ANCHOR_GRID,anchorFor,encodePoint,sample,chooseWindow} from './path.js';
export const SCHEMA=120;
export const REQUIRED_PROPERTIES=Object.freeze(['gps_schema','gps_on','gps_dimension_ok','gps_target','gps_anchor',
  ...Array.from({length:POINTS},(_,i)=>`gps_p${i}`)]);
// Os vértices só são escolhidos de novo quando a rota ou a âncora muda. Entre uma
// escolha e outra só o início anda, então quase sempre viaja um único inteiro.
export function routeFrame(previous,route,s,position,target,map){
  let frame=previous?.route===route?previous:undefined,anchor=frame?.anchor;
  // Folga na troca de âncora: parado na divisa, o jogador não fica alternando.
  if(!anchor||Math.max(Math.abs(position.x-anchor.x),Math.abs(position.z-anchor.z))>ANCHOR_GRID*0.65)anchor=anchorFor(position,map);
  if(!frame||frame.anchor!==anchor||s<frame.from-0.01){
    const from=frame&&s<frame.from?Math.max(0,s-24):s; // andando de ré
    const window=route.line.points.length?chooseWindow(route.line.points,from,anchor):[];
    frame={route,anchor,from,window,codes:window.map(p=>encodePoint(p,anchor,map)),target:encodePoint(target,anchor,map)};
  }
  const values={gps_anchor:anchor.code,gps_target:frame.target,gps_on:true};
  // Pontos repetidos = segmentos vazios, ignorados pelo cliente.
  const head=frame.window.length?encodePoint(sample(route.line.points,s),anchor,map):frame.target;
  for(let i=0;i<POINTS;i++){
    const p=frame.window[i];
    values[`gps_p${i}`]=!frame.window.length?head:!p?frame.codes.at(-1):i===0||p.s<=s?head:frame.codes[i];
  }
  return {frame,values};
}
export function inspectProperties(entity){
  const missing=[],invalid=[],readErrors=[],values={};
  for(const name of REQUIRED_PROPERTIES){
    let value;
    try{value=entity.getProperty(`coptaine:${name}`);}catch(error){
      const message=String(error);
      if(/does not exist|not defined|unknown property/i.test(message))missing.push(name);
      else readErrors.push({name,error:message});
      continue;
    }
    if(value===undefined){missing.push(name);continue;}
    values[name]=value;
    const boolean=['gps_on','gps_dimension_ok'].includes(name);
    if(boolean?typeof value!=='boolean':!Number.isInteger(value))invalid.push(name);
  }
  if(!missing.length&&!invalid.length&&!readErrors.length&&values.gps_schema===SCHEMA)return {ok:true};
  const present=Object.keys(values).length,total=REQUIRED_PROPERTIES.length;
  let code,reason;
  if(readErrors.length){code='READ_FAILED';reason=`falha ao consultar ${readErrors.length} propriedades`;}
  else if(missing.length===total){code='PLAYER_DEFINITION_MISSING';reason=`nenhuma das ${total} propriedades GPS foi carregada no jogador`;}
  else if(missing.length){code=missing.length===1&&missing[0]==='gps_schema'?'SCHEMA_MISSING':'PROPERTIES_MISSING';reason=`propriedades ausentes: ${missing.join(', ')}`;}
  else if(invalid.length){code='PROPERTY_TYPE';reason=`tipo incompatível: ${invalid.join(', ')}`;}
  else {code='SCHEMA_MISMATCH';reason=`formato ${values.gps_schema}; esperado ${SCHEMA}`;}
  return {ok:false,code,reason,present,total,missing,invalid,readErrors};
}
