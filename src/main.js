import {offers,accept} from './dispatch.js'
import {Game} from './sim.js'
import {defaults,jobs,district,money,two,cars,paints,dist,tuneCost,upgrades,clamp} from './jobs.js'
import {View} from './view.js'
import {LiteView} from './lite.js'
import {Soundtrack} from './audio.js'
import {CityMap} from './map.js'
import {inputControls} from './input.js'
import {icon} from './icons.js'
import * as ui from './menus.js'

const $=id=>document.getElementById(id)
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
const storageKey='midnight-relay:v1'
const save=defaults()
try{Object.assign(save,JSON.parse(localStorage.getItem(storageKey)||'{}'))}catch{}
const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify(save))}catch{}}
const sound=new Soundtrack()
sound.settings(save.music,save.sfx)
const panel=$('panel'),hud=$('hud')
let view,g,map,controls,mode='home',history=[],mission=0,menu=true,dirty=true
let choices=[]
let car=save.model,paint=save.paint,result=null,toastTime=0,comboTime=0
let last=0,clock=0,accum=0,lastMap=-1,unit=1
function notice(msg,delay=2){
  $('hint').hidden=true
  $('toast').hidden=false;$('toast').textContent=msg
  toastTime=clock+delay
}
function signal(type,d,n){
  switch(type){
    case 'sound':sound.play(d,n);break
    case 'save':persist();break
    case 'text':notice(d,n);break
    case 'impact':
      view.fx.impact(g.p,d)
      $('hit').style.transition='none';$('hit').style.opacity=d
      requestAnimationFrame(()=>{$('hit').style.transition='opacity .35s';$('hit').style.opacity=0})
      break
    case 'pass':
      view.fx.checkpoint(g.p)
      if(g.target?.clear&&g.heat)notice('추격을 따돌린 후 목적지로 가세요',2)
      break
    case 'combo':$('combo').textContent=d;comboTime=clock+1.3;break
    case 'end':
      result=d;persist();history=['home'];display('result');break
  }
}
function display(page,push=false){
  if(push)history.push(mode)
  controls.clear()
  if(page==='home')history=[]
  mode=page;dirty=true
  if(mode==='game')menu=false
  if(['home','garage','brief','jobs','rushInfo'].includes(mode))menu=true
  if(['pause','result','map'].includes(mode))menu=false
  hud.hidden=mode!=='game';panel.hidden=mode==='game';$('toast').hidden=true
  if(mode==='game')return
  panel.className=mode==='home'||mode==='garage'?mode:'layer'
  switch(mode){
    case 'home':panel.innerHTML=ui.home(save);break
    case 'rushInfo':panel.innerHTML=ui.rush(save);break
    case 'jobs':panel.innerHTML=ui.jobList(save);break
    case 'garage':panel.innerHTML=ui.garage(save,car,paint);break
    case 'settings':panel.innerHTML=ui.settings(save);break
    case 'guide':panel.innerHTML=ui.guide();break
    case 'brief':panel.innerHTML=ui.brief(mission,save);break
    case 'result':panel.innerHTML=ui.summary(g,result);break
    case 'pause':panel.innerHTML=ui.pause(g);break
    case 'orders':panel.innerHTML=ui.orders(g,choices);break
    case 'map':
      panel.innerHTML=ui.mapPanel(g)
      map.draw($('map'),g,true)
      $('map').addEventListener('click',e=>{
        if(!g.job&&!g.rush&&!g.order){
          g.flag=map.flag(e,$('map'))
          sound.play('checkpoint');map.draw($('map'),g,true)
        }else notice('미션 중에는 경로가 자동 지정됩니다')
      })
      break
  }
}
function start(idx){
  mission=idx
  g.reset(idx)
  view.reset()
  lastMap=-1;comboTime=0;accum=0
  history=[];display('game')
  sound.play('accept')
  if(idx===-1)notice('미니맵으로 길 찾기  ·  심야 콜로 의뢰 받기',3)
}
function back(){
  if(mode==='home')return false
  if(mode==='game')display('pause',true)
  else display(history.pop()||'home')
  return true
}
function action(key){
  if(key!=='enter'&&key!=='horn')sound.play('click')
  if(key.startsWith('request')&&mode==='orders'){
    const pick=choices[Number(key.slice(7))]
    back();accept(g,pick);return
  }
  if(key.startsWith('job')&&key!=='jobs'){
    mission=Number(key.slice(3));display('brief',true);return
  }
  if(key.startsWith('paint')){paint=Number(key.slice(5));display('garage');return}
  if(upgrades.some(([k])=>key===k)){
    const cost=tuneCost(save[key])
    if(!cost)return
    if(save.money<cost){notice('₩'+money(cost-save.money)+' 부족합니다');return}
    save.money-=cost;save[key]++;persist()
    sound.play('repair');display('garage');notice('모든 차량에 적용했습니다',1.4);return
  }
  switch(key){
    case 'home':persist();display('home');break
    case 'back':back();break
    case 'campaign':mission=save.records.length;display('brief',true);break
    case 'start':start(mission);break
    case 'orders':
      if(mode==='game'&&!g.job&&!g.rush){choices=offers(g.p);display('orders',true)}
      break
    case 'cancelOrder':g.order=null;back();notice('의뢰를 취소했습니다');break
    case 'next':mission=g.index+1;history=['home'];display('brief');break
    case 'retry':start(g.index);break
    case 'free':start(-1);break
    case 'rushInfo':display('rushInfo',true);break
    case 'rush':start(-2);break
    case 'resume':history=[];display('game');break
    case 'jobs':case 'guide':case 'map':case 'pause':case 'settings':display(key,true);break
    case 'garage':car=save.model;paint=save.paint;display(key,true);break
    case 'prevCar':case 'nextCar':{
      const fleet=Object.keys(cars)
      car=fleet[(fleet.indexOf(car)+(key==='nextCar'?1:-1)+fleet.length)%fleet.length]
      display('garage');break
    }
    case 'buy':
      if(!save.owned.includes(car)){
        const cost=cars[car].price
        if(save.money<cost){notice('₩'+money(cost-save.money)+' 부족합니다');return}
        save.money-=cost;save.owned.push(car)
      }
      save.model=car;save.paint=paint;persist();sound.play('enter');display('garage');break
    case 'steering':save.steering=1-save.steering;persist();display('settings');break
    case 'quality':save.quality=(save.quality+1)%3;resize();persist();display('settings');break
    case 'music':case 'sfx':
      save[key]=!save[key];sound.settings(save.music,save.sfx)
      persist();display('settings');break
    case 'enter':g.interact();break
    case 'horn':sound.play('horn');break
  }
}
const set=(id,text)=>{const e=$(id);if(e.textContent!==text)e.textContent=text}
function drawHud(){
  const p=g.p,q=g.target
  const onFoot=p.onFoot
  hud.classList.toggle('foot',onFoot)
  $('door').classList.toggle('ready',onFoot&&!!g.nearest)
  const door=$('door').lastElementChild,label=onFoot?'탑승':'하차'
  if(door.textContent!==label)door.textContent=label
  set('district',district(p.x,p.z))
  set('funds','₩ '+money(save.money))
  set('task',q?.name||'자유 주행')
  if(g.job)set('step',two(g.index+1)+'  '+g.job.title+'  ·  '+(g.step+1)+' / '+g.job.route.length)
  else if(!g.order&&!g.rush)set('step','숨은 테이프  '+save.tapes.length+' / 12')
  $('radio').hidden=!!g.job||g.rush
  if(!$('radio').hidden){const b=$('radio').lastElementChild,text=g.order?'진행 중':'심야 콜';if(b.textContent!==text)b.textContent=text}
  if(g.order){
    const o=g.order
    set('step',o.name+(o.type===1&&o.leg?'  ·  강한 충돌 '+o.damage+' / 3':'  ·  '+(o.leg+1)+' / 2'))
  }
  if(g.rush)set('step',g.step+'개 통과   ·   최고 '+save.best+'개')
  const remain=Math.ceil(g.order?.seconds??g.clock),timer=g.job||g.rush||g.order?Math.floor(remain/60)+':'+two(remain%60):''
  if($('timer').textContent!==timer)$('timer').innerHTML=timer?icon('time')+timer:''
  $('timer').classList.toggle('urgent',remain<=10)
  let track=$('chase')
  track.hidden=!g.heat&&!g.job?.fragile
  if(!track.hidden){
    const text=g.heat?(g.caught>.3?'체포 위기!  가속하세요':'추격 '+g.heat+'단계   ·   탈출 중'):'화물 내구도 '+Math.ceil(g.cargo)+'%'
    track.firstElementChild.textContent=text
    track.lastElementChild.style.width=(g.heat?(g.caught>.3?g.caught/4:g.escape/g.escapeGoal):g.cargo/100)*100+'%'
  }
  if(clock>=comboTime)set('combo','')
  const speed=String(Math.round(Math.abs(p.speed)*3.6)).padStart(3,'0')
  const output=onFoot?'<b>도보</b>':speed+'<span>KM/H</span>'
  if($('speed').innerHTML!==output)$('speed').innerHTML=output
  $('hp').style.transform='scaleX('+p.hp/100+')';$('tank').style.transform='scaleX('+p.boost/100+')'
  const way=$('way')
  way.hidden=!q
  if(q){
    let [u,v]=view.project(q.x,q.z,1)
    let [x,z]=view.project(p.x,p.z,1)
    const near= u>76*unit&&v>65*unit&&u<innerWidth-90*unit&&v<innerHeight-80*unit
    way.hidden=near||dist(q,p)<10
    if(!way.hidden){
      const left=65*unit,top=(!track.hidden?145:108)*unit
      const right=innerWidth-left,bottom=innerHeight-105*unit
      // Keep the indicator on the viewing ray even if the target is behind the camera.
      const vx=q.x-p.x,vz=(q.z-p.z)*.9
      const ratio=Math.max(0,Math.min(vx>0?(right-x)/vx:(left-x)/(vx||-1e-4),vz>0?(bottom-z)/vz:(top-z)/(vz||-1e-4)))
      let ex=x+vx*ratio,ey=z+vz*ratio
      if(ex>innerWidth-310*unit&&ey>innerHeight-210*unit)ex=innerWidth-314*unit
      if(ex<200*unit&&ey>innerHeight-190*unit)ex=214*unit
      if(ex<155*unit&&ey<158*unit)ex=163*unit
      if(ex<236*unit&&!$('toast').hidden&&ey<244*unit)ex=245*unit
      way.style.left=ex+'px';way.style.top=ey+'px'
      way.firstElementChild.style.transform='rotate('+Math.atan2(vx,-vz)+'rad)'
      way.lastElementChild.textContent=Math.round(dist(q,p))+' m'
      way.style.color=q.foot?'#65f9ff':'#ffe13c'
    }
  }
  const hint=$('hint')
  hint.hidden=!$('toast').hidden||g.moving||g.index!==0
  if(!hint.hidden)hint.textContent=save.steering?'좌우로 조향하고 노란 페달로 가속하세요':'왼쪽 스틱을 가고 싶은 방향으로 미세요'
  if(g.time-lastMap>1/20||lastMap<0){map.draw($('mini'),g);lastMap=g.time}
}
function resize(){
  view.resize(save.quality)
  unit=parseFloat(getComputedStyle(document.documentElement).fontSize)/16;dirty=true
}
function pause(){
  if(mode==='game')display('pause',true)
  persist();sound.pause();last=0
}
function frame(now){
  const dt=last?clamp((now-last)/1000,0,.1):0
  last=now;clock+=dt
  if(!document.hidden){
    if(mode==='game'){
      accum+=dt
      const input=controls.read()
      while(accum>=1/60&&mode==='game'){g.update(1/60,input);accum-=1/60}
    }
    if(mode==='game'||(mode==='home'&&!(view instanceof LiteView))||mode==='garage'||dirty){
      const preview=mode==='garage'?{x:-5,z:8,a:0,type:car,color:paints[paint],speed:0}:null
      view.draw(g,menu?clock:g.time,dt,menu,mode==='garage',preview)
      dirty=false
      if(mode==='game')drawHud()
    }
    if(clock>toastTime)$('toast').hidden=true
    const p=g.p
    sound.update({speed:p.speed,model:p.type,gas:p.gas||0,drift:p.drifting,police:g.heat,boost:p.boosting,driving:!p.onFoot,menu:mode!=='game'})
  }
  requestAnimationFrame(frame)
}
async function boot(){
  try{
    let canvas=$('world')
    const ctx=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})
    if(ctx){
      try {view=new View(canvas)}
      catch(e){
        console.warn(e)
        const fresh=canvas.cloneNode(false);canvas.replaceWith(fresh);canvas=fresh
      }
    }
    if(!view){
      view=new LiteView(canvas)
      await view.prepare()
    }
    resize()
    g=new Game(save,view.buildings,signal)
    map=new CityMap(view.buildings)
    controls=inputControls($,action,()=>mode==='game',()=>{sound.unlock();if(sound.paused)sound.resume()})
    window.nativePause=pause
    window.nativeBack=back
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else last=0})
    window.addEventListener('blur',pause)
    window.addEventListener('resize',resize)
    $('world').addEventListener('webglcontextlost',e=>{e.preventDefault();pause()})
    $('world').addEventListener('webglcontextrestored',()=>{dirty=true})
    display('home')
    if(DEV)window.gameTest={view,g,save,action,start,mode:()=>mode,sound,controls}
    frame(performance.now())
    $('boot').hidden=true
  }catch(error){
    console.error(error)
    $('boot').innerHTML='<div class="splash"><b>MIDNIGHT <em>RELAY</em></b><p>3D 화면을 열 수 없습니다. Android 시스템 WebView를 업데이트해 주세요.</p></div>'
  }
}
requestAnimationFrame(()=>requestAnimationFrame(boot))
