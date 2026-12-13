import {updateOrder} from './dispatch.js'
import {Traffic} from './traffic.js'
import {cars,jobs,paints,clamp,angle,dist,wrap,grid,tapes,shops} from './jobs.js'
// Each rush gate stays on the same avenue or takes a 90 degree turn.
// The next gate is revealed early so players can set up a drift.
function rushGate(prev) {
  const options=[]
  for(let d=-1;d<=1;d++)for(let blocks=2;blocks<=3;blocks++){
    const dir=(prev.dir+d+4)%4
    const x=prev.x+[0,1,0,-1][dir]*54*blocks,z=prev.z+[-1,0,1,0][dir]*54*blocks
    if(Math.max(Math.abs(x),Math.abs(z))<=216)options.push({x,z,dir,name:'릴레이 게이트'})
  }
  return options[Math.floor(Math.random()*options.length)]
}
const stationary=(x,z,a,type,color,hp=100)=>({x,z,a,type,color,hp,speed:0,vx:0,vz:0})
const heatRadius=21
const sign=Math.sign
const range=(v,d)=>clamp(v,-d,d)

// Orthogonal navigation between any two points on the street grid.
export function routeTo(p,q) {
  if(!q) return []
  const dx=q.x-p.x,dz=q.z-p.z
  if(Math.hypot(dx,dz)<11)return [q]
  const xs=grid(p.x),zs=grid(p.z),xe=grid(q.x),ze=grid(q.z)
  const xp=Math.abs(p.x-xs),zp=Math.abs(p.z-zs),xq=Math.abs(q.x-xe),zq=Math.abs(q.z-ze)
  if((xs===xe && xp<10.6 && xq<10.6)||(zs===ze && zp<10.6 && zq<10.6))return [q]
  // Pick a preferred exit when on an intersection, otherwise stay on current street.
  const vert=(xp<=8.6 && zp<=8.6)?Math.abs(dz)>Math.abs(dx):xp<=zp
  if(vert){
    if(zq<10.6)return [{x:xs,z:ze},q]
    const mid=grid((p.z+q.z)*.5)
    return [{x:xs,z:mid},{x:xe,z:mid},q]
  }
  if(xq<10.6)return [{x:xe,z:zs},q]
  const mid=grid((p.x+q.x)*.5)
  return [{x:mid,z:zs},{x:mid,z:ze},q]
}

// Resolve a circle against a building, including narrow gaps and interior positions.
function outside(p,x,z,r,b){
  let u=p.x+x-b.x,v=p.z+z-b.z
  let dx=u-range(u,b.w/2),dz=v-range(v,b.d/2)
  let d=dx*dx+dz*dz
  if(d>=r*r)return
  if(d<1e-8){
    if (b.w/2-Math.abs(u)<b.d/2-Math.abs(v)) dx=sign(u)||1
    else dz=sign(v)||1
    d=1
    r+=1+Math.min(b.w/2-Math.abs(u),b.d/2-Math.abs(v))
  } else d=Math.sqrt(d)
  dx/=d; dz/=d
  p.x+=dx*(r-d); p.z+=dz*(r-d)
  return [dx,dz]
}

export class Game{
  constructor(save, buildings, emit=()=>{}){
    this.save=save
    this.emit=emit
    this.tiles=new Map()
    for(const b of buildings){
      for(let x=Math.floor((b.x-b.w/2-4)/18);x<=Math.floor((b.x+b.w/2+4)/18);x++)
      for(let z=Math.floor((b.z-b.d/2-4)/18);z<=Math.floor((b.z+b.d/2+4)/18);z++){
        const k=x*100+z
        if(!this.tiles.has(k))this.tiles.set(k,[])
        this.tiles.get(k).push(b)
      }
    }
    this.reset()
  }
  reset(index=-1){
    const s=this.save
    this.index=index
    this.job=jobs[index]
    this.step=0; this.ended=false; this.moving=false
    this.time=this.elapsed=this.hits=this.drift=this.banked=0
    this.heat=this.escape=this.caught=this.impactCD=this.trouble=this.copCD=0
    this.cargo=100
    this.boostLock=false;this.shopCD=0;this.notified=0
    this.rush=index===-2
    this.rushGate=this.rush?{x:0,z:-108,dir:0,name:'릴레이 게이트'}:null
    this.rushNext=this.rush?rushGate(this.rushGate):null
    this.clock=this.rush?32:(this.job?.limit??0)
    this.flag=null;this.order=null;this.cops=[]
    this.parked=[]
    this.reverseDelay=0
    this.driven=0
    const [x,z,a]=this.job?.start||[3.6,16,0]
    this.p={...stationary(x,z,a*Math.PI/2,s.model,paints[s.paint]),onFoot:false,boost:100,steer:0,braking:false,drifting:false,boosting:false}
    this.traffic=new Traffic(this.p)
    let seed=91
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    if (this.job?.special){
      const t=this.target
      this.parked.push(stationary(t.x,t.z,0,t.need,t.need==='taxi'?0xffaf00:0xf1eeeb))
    }
    for(let i=-4;i<=4;i++)for(let j=-4;j<4;j++){
      let side=rand()>.5?1:-1
      let car=stationary(i*54+side*6.5,j*54+18+rand()*16,side>0?0:Math.PI,['compact','van','turbo','taxi','comet'][Math.floor(rand()*5)],paints[Math.floor(rand()*8)])
      if(dist(this.p,car)>9 && dist(car,{x:3.6,z:16})>12 && (!this.job?.special || dist(this.target,car)>10) && !tapes.some(t=>dist(t,car)<3))this.parked.push(car)
    }
    for(const [x,z,type,tint] of [[181.3,23,'comet',3],[196.5,31,'compact',1],[-88.7,-85,'turbo',2],[-73.5,-77,'taxi',0]]){
      this.parked.push(stationary(x,z,0,type,paints[tint]))
    }
    this.parked.push(stationary(-6.4,24,Math.PI,'turbo',0xe13d75))
  }
  get target(){return this.order?.target||this.rushGate||this.job?.route[this.step]||this.flag}
  get next(){return this.rushNext||this.job?.route[this.step+1]}
  get nearest(){
    let near=null,d=5.6
    for(const c of this.parked){
      if(c.hp<=0) continue
      const dc=dist(this.p,c)
      if(dc<5.6&&this.target?.need===c.type)return c
      if(dc<d){ d=dc;near=c }
    }
    return near
  }
  get available(){ return this.tiles.get(Math.floor(this.p.x/18)*100+Math.floor(this.p.z/18))||[] }
  msg(text,sec=2){this.emit('text',text,sec)}
  sound(name,n=1){this.emit('sound',name,n)}
  credit(amount){
    this.banked+=amount; this.save.money+=amount
    this.emit('save')
  }
  interact(){
    if(this.ended)return
    const p=this.p
    if(p.onFoot){
      let c=this.nearest
      if(!c) {this.msg('주차된 차 옆으로 이동하세요');return}
      this.parked.splice(this.parked.indexOf(c),1)
      Object.assign(p,c,{onFoot:false,braking:false})
      this.sound('enter')
      this.msg(cars[c.type].name,1.1)
    }else{
      if(Math.abs(p.speed)>7){this.msg('속도를 줄여야 내릴 수 있어요');return}
      const available=this.available
      let spot
      for(const side of [-1,1,-2,2]){
        let a=p.a+(Math.abs(side)===2?Math.PI/2:0)
        let d=side*(Math.abs(side)===1?2:1.58)
        let x=p.x+Math.cos(a)*d, z=p.z+Math.sin(a)*d
        if(Math.max(Math.abs(x),Math.abs(z))<225.4&&!available.some(b=>Math.abs(b.x-x)<b.w/2+.48&&Math.abs(b.z-z)<b.d/2+.48)
          &&!this.parked.some(c=>dist(c,{x,z})<1.6)){spot={x,z};break}
      }
      if(!spot){this.msg('주변이 좁아요. 조금 더 이동하세요');return}
      this.parked.push(stationary(p.x,p.z,p.a,p.type,p.color,p.hp))
      Object.assign(p,spot,{onFoot:true,boosting:false,drifting:false,vx:0,vz:0,speed:0})
      this.sound('exit')
    }
    this.notified=0;this.moving=true
  }
  move(dt,i) {
    const p=this.p, s=this.save
    const stick=i.stick
    if(p.onFoot){
      const dx=stick?.x??i.steer, dz=stick?.z??(i.brake-i.gas)
      const n=Math.hypot(dx,dz)
      if(n>.07){
        p.a=Math.atan2(dx,-dz)
        p.speed=Math.min(n*1.32,1)*(i.boost?9:6.3)
      }else p.speed=0
      p.vx=Math.sin(p.a)*p.speed; p.vz=-Math.cos(p.a)*p.speed
    }else{
      const model=cars[p.type],v=Math.abs(p.speed)
      let right=i.steer,gas=i.gas,brake=i.brake
      let max=model.max+s.engine*1.7
      let turn=clamp(1.12+v*.125,1,3.05)*model.grip*(i.hand?1.43:1)
      if(stick && !s.steering){
        const delta=wrap(Math.atan2(stick.x,-stick.z)-p.a)
        right=range(delta*3,1)
        turn=(3.95+.85*(v<9))*model.grip*(i.hand?1.2:1)
        if(!brake)gas=Math.max(gas,clamp(Math.hypot(stick.x,stick.z)*1.25,0,1))
        if(Math.abs(delta)>.85&&v>11&&!i.hand){p.speed*=1-2.25*dt}
      }else if(stick)right=clamp(stick.x*1.45,-1,1)
      p.steer+=(right-p.steer)*Math.min(1,dt*(stick?22:13))
      p.a=wrap(p.a+p.steer*turn*dt*(p.speed<-.2?-1:1))
      if(!i.boost||p.boost>=23)this.boostLock=false
      const turbo=!!(i.boost&&p.boost>0&&!this.boostLock&&!brake)
      if(turbo&&!p.boosting)this.sound('boost')
      p.boosting=turbo
      if(turbo){gas=1; max+=11;p.boost=Math.max(0,p.boost-dt*(35-s.nitro*5));if(!p.boost)this.boostLock=true}
      p.gas=gas
      p.braking=!!(brake||i.hand)
      p.drifting=(!!i.hand || Math.abs(p.steer)>.74&&v>17)&&v>7
      if(brake){
        if(p.speed>0){
          p.speed=Math.max(0,p.speed-dt*29)
          this.reverseDelay=.4
        }else if(this.reverseDelay>0)this.reverseDelay-=dt
        else p.speed-=dt*9
      }else{
        this.reverseDelay=0
        if(gas){
          if(p.speed<max)p.speed+=dt*(p.speed<0?24:(model.accel+s.engine*1.35)*(turbo?1.8:1)*gas)
        }else p.speed-=range(p.speed,(p.auto?18:3.6+v*.11)*dt)
        if(gas)p.auto=!!(stick&&!s.steering)
      }
      if(i.hand)p.speed-=range(p.speed,dt*12)
      if(p.speed>max)p.speed=Math.max(max,p.speed-16*dt)
      p.speed=clamp(p.speed,-10,turbo?max:max+11)
      const grip=1-Math.exp(-dt*(p.drifting?(i.hand?3.6:6.8):14)*model.grip)
      p.vx+=(Math.sin(p.a)*p.speed-p.vx)*grip
      p.vz+=(-Math.cos(p.a)*p.speed-p.vz)*grip
      if(p.drifting&&Math.abs(p.steer)>.3&&this.impactCD<0)this.drift+=dt*Math.hypot(p.vx,p.vz)
      else if(this.drift>0){
        if(this.drift>5){
          let reward=Math.min(40,Math.floor(this.drift))
          this.credit(reward)
          this.emit('combo','DRIFT  +₩'+reward)
        }
        this.drift=0
      }
      if(!turbo)p.boost=Math.min(100,p.boost+dt*(p.drifting?17:4.5))
    }
    p.x+=p.vx*dt; p.z+=p.vz*dt
    this.driven+=Math.hypot(p.vx,p.vz)*dt
  }
  contact(nx,nz,object){
    const p=this.p
    const side=nx*p.vx+nz*p.vz
    const force=Math.max(0,(object?.vx||0)*nx+(object?.vz||0)*nz-side)
    if(p.onFoot){
      if(object?.stun!=null)object.stun=.4
      return
    }
    if(side<0){
      p.vx-=nx*side*1.18;p.vz-=nz*side*1.18
      const projected=Math.sin(p.a)*p.vx-Math.cos(p.a)*p.vz
      p.speed=range(projected,Math.abs(p.speed))
    }
    if(force<4||this.impactCD>0)return
    this.impactCD=.62
    if(object && object.stun!=null)object.stun=1.2
    const police=object?.type==='police'
    if(police){
      // Give the driver room to steer after the initial ram.
      object.speed=-4
      object.vx=object.vz=0
      object.stun=1.45
    }
    const damage=(Math.min(force,33)*.43+(police?2:0))/(cars[p.type].armor*(1+this.save.armor*.24))
    p.hp=Math.max(0,p.hp-damage)
    this.emit('impact',Math.min(1,force/21));this.sound('impact',Math.min(1,force/24))
    if(force>7||police){
      this.hits++
      if(this.order?.leg&&this.order.type===1)this.order.damage++
      if(this.job?.fragile)this.cargo=Math.max(0,this.cargo-damage*2.2)
      if(object&&!police){
        this.trouble+=1
        if(this.trouble>=1.65&&(!this.job||this.index>1)){
          this.trouble=0;this.wanted(Math.min(3,this.heat+1))
        }
      }
      if(police)this.escape=Math.max(0,this.escape-1)
    }
  }
  collisions(){
    const p=this.p,r=p.onFoot?.4:1.09
    const ax=Math.sin(p.a),az=-Math.cos(p.a)
    const walls=this.available
    const objects=[]
    for(const list of [this.parked,this.cops,this.traffic.cars])for(const c of list)
      if(Math.abs(c.x-p.x)<5.6&&Math.abs(c.z-p.z)<5.6)objects.push(c)
    for(let offset=p.onFoot?0:-1.13;offset<=1.14;offset+=p.onFoot?2:1.13){
      const x=ax*offset,z=az*offset
      for(const b of walls){
        const normal=outside(p,x,z,r,b)
        if(normal)this.contact(...normal)
      }
      for(const c of objects){
        const fx=Math.sin(c.a),fz=-Math.cos(c.a)
        const u=p.x+x-c.x,v=p.z+z-c.z
        const t=range(u*fx+v*fz,1.16)
        const dx=u-fx*t,dz=v-fz*t,dd=dx*dx+dz*dz
        if(dd>=(r+1.07)**2)continue
        const d=Math.sqrt(dd)||.001
        p.x+=dx/d*(r+1.07-d);p.z+=dz/d*(r+1.07-d)
        this.contact(dx/d,dz/d,c)
      }
      for(const k of ['x','z']){
        const s=k==='x'?x:z, v=p[k]+s
        if(Math.abs(v)>226-r){
          p[k]=sign(v)*(226-r)-s
          this.contact(k==='x'?-sign(v):0,k==='z'?-sign(v):0)
        }
      }
    }
  }
  wanted(level){
    if(this.heat)this.escape*=.6
    else this.escape=0
    this.heat=Math.max(level,this.heat)
    this.sound('alert')
    this.msg('추격 시작  ·  속도를 유지해 따돌리세요',2.4)
  }
  police(dt){
    const p=this.p
    let nearest=500
    this.copCD-=dt
    if(this.cops.length<this.heat&&this.copCD<=0){
      const vertical=Math.abs(p.x-grid(p.x))<=Math.abs(p.z-grid(p.z))
      let x=vertical?grid(p.x)+2:p.x-(28+this.cops.length*10)*sign(Math.sin(p.a)||1)
      let z=vertical?p.z+(28+this.cops.length*10)*sign(Math.cos(p.a)||1):grid(p.z)-2
      if(Math.abs(x)>222)x=p.x+sign(x)*-30
      if(Math.abs(z)>222)z=p.z+sign(z)*-30
      const c=stationary(x,z,angle({x,z},p),'police',0xdfeaff)
      c.stun=0
      this.cops.push(c)
      this.copCD=2
    }
    for(let i=0;i<this.cops.length;i++){
      const c=this.cops[i],d=dist(c,p)
      nearest=Math.min(nearest,d)
      const path=routeTo(c,p)
      let q=path[0]
      if(dist(c,q)<5&&path.length>1)q=path[1]
      const delta=wrap(angle(c,q)-c.a)
      c.a+=range(delta,dt*4.3)
      let target=clamp(18+this.heat*1.9+d*.16-i*1.9,14,31)
      if(Math.abs(delta)>.6)target=10
      if(d<6)target=clamp(p.speed+3,4,22)
      c.stun-=dt
      c.speed+=range((c.stun>0?-2:target)-c.speed,dt*16)
      c.vx=Math.sin(c.a)*c.speed;c.vz=-Math.cos(c.a)*c.speed
      c.x+=c.vx*dt;c.z+=c.vz*dt
      for(const wall of this.tiles.get(Math.floor(c.x/18)*100+Math.floor(c.z/18))||[])outside(c,0,0,1.8,wall)
      for(let j=0;j<i;j++){
        const other=this.cops[j],sep=dist(other,c)
        if(sep<4){c.x+=(c.x-other.x)/(sep||1)*(4-sep);c.z+=(c.z-other.z)/(sep||1)*(4-sep)}
      }
    }
    this.caught=clamp(this.caught+dt*(nearest<6.5&&Math.abs(p.speed)<4?1:-1.8),0,4)
    if(this.caught>=4){this.finish(false,'추격대에 붙잡혔습니다');return}
    this.escape=clamp(this.escape+dt*(nearest>heatRadius?1:Math.abs(p.speed)>17?.7:nearest<9?-.49:0),0,16)
    if(this.escape>=this.escapeGoal){
      this.heat=0;this.caught=0;this.cops.length=0;this.credit(120)
      this.sound('coin');this.msg('추격 탈출  +₩120')
    }
  }
  get escapeGoal(){return 4+this.heat*2.3}
  finish(won,reason){
    if(this.ended)return
    this.ended=true
    let pay=0,stars=0
    if(won&&this.job){
      stars=1+Number(this.clock>this.job.limit*.4)+Number(this.hits<=2)
      pay=this.job.pay+100*(stars-1)
      const prev=this.save.records[this.index]
      this.save.records[this.index]={stars:Math.max(prev?.stars||0,stars),time:Math.min(prev?.time??Infinity,this.elapsed)}
      this.credit(pay)
    }
    this.sound(won?'win':'fail')
    this.emit('end',{won,reason,pay,stars})
  }
  objective(dt){
    const p=this.p,t=this.target
    if(!t)return
    if(dist(p,t)>(t.foot?2.8:t.need?5.7:8.5))return
    if(this.rush){
      if(p.onFoot)return
      this.step++
      this.rushGate=this.rushNext
      this.rushNext=rushGate(this.rushGate)
      const extra=Math.max(5,10-Math.floor(this.step/4))
      this.clock=Math.min(60,this.clock+extra)
      p.boost=Math.min(p.boost+26,100)
      p.hp=Math.min(100,p.hp+4)
      const reward=Math.min(240,50+this.step*10)
      this.save.best=Math.max(this.save.best,this.step)
      this.credit(reward)
      if(this.step%4===0)this.wanted(Math.min(3,this.step/4))
      this.emit('combo','+'+extra+' s   ·   +₩'+reward)
      this.emit('pass',this.step)
      this.sound('checkpoint')
      return
    }
    if(!this.job){this.flag=null;this.sound('checkpoint');this.msg('목적지에 도착했습니다');return}
    let hint=''
    if(t.need&&(p.onFoot||p.type!==t.need)) hint=p.onFoot?cars[t.need].name+' 옆에서 탑승하세요':'하차 후 '+cars[t.need].name+'에 탑승하세요'
    else if(t.foot&&!p.onFoot)hint='정차 후 하차 버튼을 누르세요'
    else if(!t.foot&&p.onFoot)hint='근처 차량에 탑승하세요'
    else if(t.clear&&this.heat)hint='추격을 따돌린 후 돌아오세요'
    if(hint){if(this.notified<=0){this.notified=2.3;this.msg(hint)}return}
    this.step++; this.notified=0
    if(t.heat)this.wanted(t.heat)
    if(!this.target)this.finish(true,this.job.title)
    else{
      this.sound('checkpoint')
      this.emit('pass',this.step)
      p.boost=Math.min(100,p.boost+18)
    }
  }
  update(dt,input){
    if(this.ended)return
    this.time+=dt
    if(!this.moving&&(input.gas||input.brake||input.stick||input.boost||input.steer))this.moving=true
    if(this.moving){
      this.elapsed+=dt
      if(this.job||this.rush){
        this.clock=Math.max(0,this.clock-dt)
        if(!this.clock){this.finish(false,'제한 시간이 끝났습니다');return}
      }
    }
    this.impactCD-=dt;this.shopCD-=dt;this.notified-=dt;this.trouble=Math.max(0,this.trouble-dt*.04)
    const p=this.p
    this.move(dt,input)
    this.traffic.update(dt,this.time,p,this.parked)
    if(this.heat)this.police(dt)
    if(this.ended)return
    this.collisions()
    if(this.cargo<=0||p.hp<=0){this.finish(false,this.cargo<=0?'화물이 파손됐습니다':'차량이 파손됐습니다');return}
    for(let t of tapes)if(!this.save.tapes.includes(t.i)&&dist(t,p)<3.3){
      this.save.tapes.push(t.i);this.credit(250)
      this.sound('coin');this.msg('숨은 테이프  '+this.save.tapes.length+' / '+tapes.length+'   +₩250')
    }
    if(this.shopCD<=0&&!p.onFoot&&shops.some(t=>dist(p,t)<4)){
      if(p.hp<99.9||p.boost<=85){
        p.hp=p.boost=100;this.sound('repair');this.msg('차량 수리  ·  니트로 충전',1.5)
        this.shopCD=15
      }
    }
    if(this.order)updateOrder(this,dt)
    else this.objective(dt)
  }
}
