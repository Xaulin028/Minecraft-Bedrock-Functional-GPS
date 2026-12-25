import {world,system} from '@minecraft/server';
import {ActionFormData,ModalFormData} from '@minecraft/server-ui';
import {NAV} from './data/navigation.js';
import {BUILD} from './data/build.js';
import {SCHEMA,REQUIRED_PROPERTIES,routeFrame,inspectProperties} from './protocol.js';
import {createNetwork,findRoute,locateProgress,distance} from './router.js';
import {buildLine} from './path.js';

const net=createNetwork(NAV),sessions=new Map(),locks=new Set(),sent=new Map(),warned=new Set();
const compatiblePlayers=new Set(),compatibilityRetry=new Map();
const frames=new Map();
const BUILD_NAME=`Coptaine GPS ${BUILD.version.join('.')} | traçado suave`;
console.info(`[${BUILD_NAME}] iniciado; formato ${SCHEMA}; BP ${BUILD.bp_uuid}; RP esperado ${BUILD.rp_uuid}.`);
const MODE='coptaine:gps_mode',DEST='coptaine:gps_destination';
const MESSAGE={START_TOO_FAR:'Você está longe de uma rua cadastrada. Aproxime-se da malha de navegação.',TARGET_TOO_FAR:'O destino está longe de uma rua cadastrada. Escolha uma entrada ou ponto de acesso.',NO_ROUTE:'Não existe ligação permitida entre esses pontos para o modo escolhido.'};
const tell=(p,s)=>p.sendMessage(`§d[GPS]§r ${s}`);
function compatible(p){
  if(compatiblePlayers.has(p.id))return true;
  const previous=compatibilityRetry.get(p.id);
  if(previous&&system.currentTick<previous.next)return false;
  let result=inspectProperties(p);
  if(result.code==='SCHEMA_MISMATCH'){
    // Valor de uma versão anterior guardado no jogador.
    try{p.setProperty('coptaine:gps_schema',SCHEMA);result=inspectProperties(p);}catch{}
  }
  if(result.ok){compatiblePlayers.add(p.id);compatibilityRetry.delete(p.id);console.info(`[${BUILD_NAME}] propriedades do jogador OK: ${p.name}.`);return true;}
  compatibilityRetry.set(p.id,{next:system.currentTick+100,result});
  if(!previous){
    console.warn(`[${BUILD_NAME}] diagnóstico ${result.code}: ${result.reason}; presentes ${result.present}/${result.total}. Detalhes: ${JSON.stringify(result)}. Este teste consulta o jogador no servidor e não comprova qual RP está ativo.`);
    try{tell(p,`As propriedades do GPS no jogador não passaram na verificação (${result.present}/${result.total} presentes). Use o item GPS para ver o diagnóstico.`);}catch{}
  }
  return false;
}
async function showDiagnostic(p){
  const result=inspectProperties(p);
  const common=`Script BP: ${BUILD.version.join('.')}\nFormato esperado: ${SCHEMA}\n`;
  let body=common;
  if(result.ok)body+=`Todas as ${REQUIRED_PROPERTIES.length} propriedades do GPS estão disponíveis no jogador.`;
  else{
    body+=`Propriedades presentes: ${result.present}/${result.total}\n${result.reason}\n\n`;
    if(result.code==='PLAYER_DEFINITION_MISSING')body+='O script está ativo, mas a definição do jogador com o GPS não foi carregada. Confira erros Actor no Log de Conteúdo e se outro Behavior Pack redefine minecraft:player.';
    else if(result.code==='SCHEMA_MISSING')body+='As demais propriedades existem; falta gps_schema, declarada em BP/entities/player.json. Confira esse arquivo e os erros Actor.';
    else if(result.code==='READ_FAILED')body+='O Minecraft recusou a leitura das propriedades. O Log de Conteúdo contém o erro completo.';
    else body+='Confira BP/entities/player.json e os erros Actor no Log de Conteúdo. Pode haver uma definição incompleta ou sobreposta por outro Behavior Pack.';
    body+='\n\nEsta verificação roda no servidor; ela não identifica o Resource Pack selecionado no cliente.';
  }
  console.info(`[${BUILD_NAME}] diagnóstico manual ${p.name}: ${JSON.stringify(result)}`);
  await new ActionFormData().title(`GPS ${BUILD.version.join('.')} — diagnóstico`).body(body).button('Fechar').show(p);
}
function set(p,name,value){
  let values=sent.get(p.id);
  if(!values)sent.set(p.id,values=new Map());
  if(values.get(name)===value)return;
  p.setProperty(`coptaine:${name}`,value);values.set(name,value);
}
function hide(p){frames.delete(p.id);set(p,'gps_on',false);}
function publish(p,s,progress){
  const {frame,values}=routeFrame(frames.get(p.id),s.route,progress,p.location,s.target,NAV.map);
  frames.set(p.id,frame);
  for(const name in values)set(p,name,values[name]);
}
function planRoute(from,target,mode){
  const route=findRoute(net,from,target,mode,NAV.settings);
  if(!route.error)route.line=buildLine(net,route);
  return route;
}
function stop(p,message='Navegação encerrada.'){
  p.setDynamicProperty(DEST,undefined);sessions.delete(p.id);if(compatible(p))hide(p);tell(p,message);
}
function inMap(p){const m=NAV.map;return p.x>=m.originX&&p.x<=m.originX+m.spanX&&p.z>=m.originZ&&p.z<=m.originZ+m.spanZ;}
function begin(p,target,mode){
  if(!compatible(p))return;
  if(!NAV.configured){tell(p,'As ruas ainda não foram configuradas. Consulte LEIA-ME.md e prepare navigation/roads.json ou a máscara de ruas.');return;}
  if(p.dimension.id!==NAV.map.dimension){tell(p,'Este GPS está configurado para outra dimensão.');return;}
  if(!Number.isFinite(target.x)||!Number.isFinite(target.z)||!inMap(target)){tell(p,'Destino fora dos limites cartografados.');return;}
  const route=planRoute(p.location,target,mode);
  if(route.error){tell(p,MESSAGE[route.error]??route.error);return;}
  p.setDynamicProperty(MODE,mode);p.setDynamicProperty(DEST,JSON.stringify(target));
  const session={target,mode,route,index:0,nextPlan:system.currentTick+60};
  sessions.set(p.id,session);
  publish(p,session,0);
  tell(p,`${NAV.demo?'§eDEMONSTRAÇÃO — ruas fictícias.§r ':''}Rota para ${target.name??'destino'}: ${Math.round(route.length)} blocos pelas ruas. O minimapa fica visível durante a navegação.`);
  return true;
}
async function selectDestination(p){
  const form=new ActionFormData().title('GPS — destinos');
  for(const d of NAV.destinations)form.button(d.name);
  form.button('Coordenadas X / Z');
  const r=await form.show(p);if(r.canceled)return;
  let target=NAV.destinations[r.selection];
  if(!target){
    const m=await new ModalFormData().title('GPS — coordenadas').textField('Coordenada X','Ex.: 208').textField('Coordenada Z','Ex.: 0').show(p);
    if(m.canceled)return;
    const values=m.formValues??[];
    if(!String(values[0]??'').trim()||!String(values[1]??'').trim()){tell(p,'Preencha X e Z.');return;}
    target={name:'Destino personalizado',x:Number(String(values[0]).replace(',','.')),z:Number(String(values[1]).replace(',','.'))};
  }
  begin(p,target,p.getDynamicProperty(MODE)==='walk'?'walk':'car');
}
async function menu(p){
  if(locks.has(p.id))return;locks.add(p.id);
  try{
    if(!compatible(p)){await showDiagnostic(p);return;}
    const mode=p.getDynamicProperty(MODE)==='walk'?'walk':'car';
    const form=new ActionFormData().title(`GPS ${BUILD.version.join('.')} — rotas`).body(
      `${NAV.demo?'§eDADOS DE DEMONSTRAÇÃO§r\n':''}${NAV.configured?'Malha de ruas carregada.':'§eFalta configurar as ruas do seu mundo.§r'}\nModo: ${mode==='car'?'veículo':'a pé'}\nO GPS usa apenas as ruas cadastradas; não verifica obstáculos do mundo em tempo real.`
    ).button('Escolher destino').button(`Trocar para ${mode==='car'?'a pé':'veículo'}`).button('Cancelar rota').button('Como configurar');
    const r=await form.show(p);if(r.canceled)return;
    if(r.selection===0)await selectDestination(p);
    else if(r.selection===1){
      const next=mode==='car'?'walk':'car';p.setDynamicProperty(MODE,next);
      const s=sessions.get(p.id);
      if(s){if(!begin(p,s.target,next))stop(p,'Rota encerrada: destino indisponível no modo selecionado.');}
      else tell(p,`Modo alterado para ${next==='car'?'veículo':'a pé'}.`);
    }else if(r.selection===2)stop(p);
    else tell(p,'No pacote de edição: desenhe ruas brancas em navigation/ruas_modelo.png. Execute tools/mask_to_roads.py e atualize scripts/data/navigation.js. Leia LEIA-ME.md. Não há ruas reais detectadas automaticamente na imagem original.');
  }catch(e){console.warn(`[Minimapa GPS] menu: ${e}`);try{tell(p,'Não foi possível abrir o menu. Feche outras telas e use o GPS novamente.');}catch{}}
  finally{locks.delete(p.id);}
}
// Food use is deliberately short and converts back to the same item.
world.afterEvents.itemStartUse.subscribe(e=>{
  if(e.itemStack?.typeId==='coptaine:gps')system.runTimeout(()=>menu(e.source),6);
});
system.afterEvents.scriptEventReceive.subscribe(e=>{
  const p=e.sourceEntity;if(!p||p.typeId!=='minecraft:player')return;
  if(e.id==='coptaine:gps')system.run(()=>menu(p));
  else if(e.id==='coptaine:gps_stop')system.run(()=>stop(p));
  else if(e.id==='coptaine:gps_diagnostico')system.run(()=>showDiagnostic(p).catch(err=>console.warn(`[${BUILD_NAME}] diagnóstico: ${err}`)));
});
world.afterEvents.playerLeave.subscribe(e=>{
  sessions.delete(e.playerId);locks.delete(e.playerId);warned.delete(e.playerId);
  compatiblePlayers.delete(e.playerId);compatibilityRetry.delete(e.playerId);
  frames.delete(e.playerId);sent.delete(e.playerId);
});
world.afterEvents.playerSpawn.subscribe(e=>system.runTimeout(()=>{
  const p=e.player;
  compatiblePlayers.delete(p.id);compatibilityRetry.delete(p.id);
  sent.delete(p.id);
  try{if(!compatible(p))return;hide(p);if(!e.initialSpawn)return;
    const raw=p.getDynamicProperty(DEST);if(typeof raw==='string'&&NAV.configured){
      const target=JSON.parse(raw),mode=p.getDynamicProperty(MODE)==='walk'?'walk':'car';
      // Resume even if the player reconnects in another dimension: keep destination pending.
      if(Number.isFinite(target.x)&&Number.isFinite(target.z))sessions.set(p.id,{target,mode,index:0,nextPlan:0});
    }
  }catch(err){console.warn(`[Minimapa GPS] carregar: ${err}`);}
},20));

system.runInterval(()=>{
  for(const p of world.getAllPlayers()){
    try{
      if(!compatible(p))continue;
      const correct=p.dimension.id===NAV.map.dimension;
      set(p,'gps_dimension_ok',correct);
      const s=sessions.get(p.id);if(!s)continue;
      if(!correct){hide(p);s.route=undefined;s.nextPlan=0;continue;}
      const pos=p.location;
      if(distance(pos,s.target)<=NAV.settings.arrivalRadius&&(!Number.isFinite(s.target.y)||Math.abs(pos.y-s.target.y)<=NAV.settings.levelTolerance)){
        stop(p,'Você chegou ao destino.');continue;
      }
      if(s.route?.legs.length===0&&distance(pos,s.route.target.point)<=NAV.settings.maxSnapDistance){
        publish(p,s,0);
        if(NAV.settings.showActionbar)p.onScreenDisplay.setActionBar('GPS: siga até o marcador do destino.');
        continue;
      }
      let progress=s.route?locateProgress(net,s.route,pos,s.index,NAV.settings.levelTolerance,NAV.settings.offRouteDistance):null;
      if((!progress||progress.distance>NAV.settings.offRouteDistance)&&system.currentTick>=s.nextPlan){
        const route=planRoute(pos,s.target,s.mode);s.nextPlan=system.currentTick+60;
        if(route.error){
          hide(p);s.route=undefined;
          if(s.lastError!==route.error){tell(p,MESSAGE[route.error]??route.error);s.lastError=route.error;}
          continue;
        }
        s.lastError=undefined;s.route=route;s.index=0;
        progress=locateProgress(net,route,pos,0,NAV.settings.levelTolerance);
      }
      if(!progress||!s.route){hide(p);continue;}
      s.index=progress.index;
      publish(p,s,progress.s);
      // opt-in actionbar only, to avoid overwriting other addons' HUD messages.
      if(NAV.settings.showActionbar)p.onScreenDisplay.setActionBar(`GPS: ${s.target.name??'destino'} | ${Math.round(progress.remaining)} blocos pelas ruas${progress.remaining<2?' | siga até o marcador':''}`);
    }catch(e){
      if(!warned.has(p.id)){warned.add(p.id);console.warn(`[Minimapa GPS] ${p.name}: ${e}`);try{tell(p,'Erro ao sincronizar o GPS. Verifique o Log de Conteúdo e conflitos no arquivo player.json.');}catch{}}
    }
  }
},4);
