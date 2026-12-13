import * as T from 'three'
import {createCity} from './city.js'
import {makeCar,makePerson} from './models.js'
import {clamp,dist,angle,tapes,shops,paints} from './jobs.js'
import {routeTo} from './sim.js'

const PI=Math.PI
const box=new T.BoxGeometry(1,1,1)
const quad=new T.PlaneGeometry()
const obj=new T.Object3D()
const flat=(color,params={})=>new T.MeshBasicMaterial({color,...params})
function mesh(root,geo,mat,x=0,y=0,z=0){
  const m=new T.Mesh(geo,mat)
  root.add(m);m.position.set(x,y,z)
  return m
}

function markerTexture(name,color) {
  const c=document.createElement('canvas')
  c.width=c.height=128
  const ctx=c.getContext('2d')
  ctx.translate(64,57)
  ctx.shadowColor=color;ctx.shadowBlur=14
  ctx.fillStyle=color
  ctx.beginPath()
  ctx.moveTo(-12,33);ctx.lineTo(0,59);ctx.lineTo(12,33);ctx.fill()
  ctx.beginPath();ctx.arc(0,0,44,0,PI*2);ctx.fill()
  ctx.shadowBlur=0
  ctx.strokeStyle='#101528';ctx.lineWidth=7;ctx.lineJoin='round'
  ctx.fillStyle='#101528'
  if(name==='repair'){
    ctx.fillRect(-7,-26,14,52);ctx.fillRect(-26,-7,52,14)
  }else if(name==='tape'){
    ctx.strokeRect(-25,-17,50,34);ctx.fillRect(-12,7,24,7)
    ctx.beginPath();ctx.arc(-11,-4,6,0,PI*2);ctx.arc(11,-4,6,0,PI*2);ctx.fill()
  }else{
    ctx.beginPath();ctx.moveTo(-22,-14);ctx.lineTo(0,9);ctx.lineTo(22,-14);ctx.lineTo(22,1);ctx.lineTo(0,24);ctx.lineTo(-22,1);ctx.fill()
  }
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  return map
}
function marker(scene,type,color,size){
  const group=new T.Group()
  const icon=new T.Sprite(new T.SpriteMaterial({map:markerTexture(type,color),depthWrite:false,depthTest:false,fog:false}))
  icon.scale.setScalar(size)
  icon.renderOrder=20
  group.add(icon)
  scene.add(group)
  group.userData.icon=icon
  return group
}

class Effects{
  constructor(scene){
    this.pool=[];this.traces=[]
    this.mesh=new T.InstancedMesh(box,flat(0xffffff),200)
    this.mesh.frustumCulled=false;scene.add(this.mesh)
    this.lines=new T.InstancedMesh(quad,flat(0x010410,{transparent:true,opacity:.64,depthWrite:false}),100)
    this.lines.frustumCulled=false;scene.add(this.lines)
    this.shake=0;this.next=0
  }
  spark(x,y,z,vx,vy,vz,life,size,color){
    if(this.pool.length>=200)return
    this.pool.push({x,y,z,vx,vy,vz,t:life,life,size,color})
  }
  checkpoint(p){
    for(let i=0;i<28;i++){
      const a=i*PI/14
      this.spark(p.x+Math.cos(a)*1.8,.42,p.z+Math.sin(a)*1.8,
        Math.cos(a)*6,Math.random()*6,Math.sin(a)*6,.35+Math.random()*.33,.19,i%2?0xffd92a:0xfff7b6)
    }
  }
  impact(p,strength){
    this.shake=strength*.35
    for(let j=0;j<30;j++){
      const a=Math.random()*PI*2
      const speed=3+Math.random()*7
      this.spark(p.x+Math.sin(p.a)*1.6,.65,p.z-Math.cos(p.a)*1.6,
        Math.cos(a)*speed,Math.random()*7,Math.sin(a)*speed,.25+Math.random()*.4,.095+Math.random()*.08,j%2?0xffe182:0xff601a)
    }
  }
  update(p,t,dt){
    this.shake=Math.max(0,this.shake-dt*1.3)
    if(!p.onFoot&&(p.boosting||p.drifting)){
      const ax=Math.sin(p.a),az=-Math.cos(p.a)
      for(let j of [-1,1]){
        const x=p.x-2.19*ax-.78*az*j,z=p.z-2.19*az+.78*ax*j
        if(p.boosting)for(let n=0;n<4;n++){
          let v=3+Math.random()*10
          this.spark(x+Math.random()*.19,.4,z+Math.random()*.19,-ax*v,Math.random(),-az*v,.09+Math.random()*.095,.14+Math.random()*.11,n%2?0x30cdff:0xe8faff)
        }
        if(p.drifting){
          this.spark(x,.23,z,-ax*4+Math.random(),1.6,-az*4+Math.random(),.24+Math.random()*.25,.20+Math.random()*.21,0x9295bf)
          if(this.next<=t)this.traces.push({x,z,t,a:Math.atan2(p.vx,-p.vz)})
        }
      }
      if(this.next<=t)this.next=t+.027
    }
    this.traces=this.traces.filter(o=>t-o.t<4).slice(-100)
    this.lines.count=this.traces.length
    this.traces.forEach((e,i)=>{
      obj.position.set(e.x,.115,e.z);obj.rotation.set(-PI/2,-e.a,0,'YXZ')
      obj.scale.set(.185,1.3,1);obj.updateMatrix()
      this.lines.setMatrixAt(i,obj.matrix)
    })
    this.lines.instanceMatrix.needsUpdate=true
    let n=0
    for(const s of this.pool){
      s.t-=dt;if(s.t<=0)continue
      s.x+=s.vx*dt;s.z+=s.vz*dt;s.y=Math.max(.135,s.y+s.vy*dt);s.vy-=dt*9.8
      obj.position.set(s.x,s.y,s.z);obj.rotation.set(s.t*12,s.t*18,0);obj.scale.setScalar(s.size*Math.sqrt(s.t/s.life));obj.updateMatrix()
      this.mesh.setMatrixAt(n,obj.matrix);this.mesh.setColorAt(n,new T.Color(s.color))
      this.pool[n++]=s
    }
    this.pool.length=n;this.mesh.count=n
    if(n){this.mesh.instanceColor.needsUpdate=true;this.mesh.instanceMatrix.needsUpdate=true}
  }
}

export class View{
  constructor(canvas){
    const scene=this.scene=new T.Scene()
    const renderer=this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
    renderer.setClearColor(0x202e55)
    scene.fog=new T.Fog(0x263159,54,125)
    this.camera=new T.PerspectiveCamera(47,1,.19,195)
    scene.add(new T.HemisphereLight(0xe0eaff,0x8a79bd,1.65))
    const dir=new T.DirectionalLight(0xffefd4,1.85);dir.position.set(-20,35,12);scene.add(dir)
    this.city=createCity(scene)
    this.buildings=this.city.buildings
    this.pool=new Map()
    this.fx=new Effects(scene)
    this.screen=new T.Vector3()
    this.target=marker(scene,'target','#ffd737',3.8)
    this.foot=marker(scene,'target','#62f8ff',3.5)
    this.objects=[]
    for(const [list,type,c] of [[shops,'repair','#52fac4'],[tapes,'tape','#ef70ff']]){
      let tmp=marker(scene,type,c,2.95)
      scene.remove(tmp)
      for(let o of list){
        const m=tmp.children[0].clone()
        scene.add(m);this.objects.push({m,o})
      }
    }
    for(const [group,c,r] of [[this.target,0xffda33,4.4],[this.foot,0x41eaff,2.25]]){
      const ring=mesh(group,new T.RingGeometry(r-.25,r,56),flat(c,{transparent:true,opacity:.93,depthWrite:false}),0,.135,0)
      ring.rotation.x=-PI/2
      const tube=mesh(group,new T.CylinderGeometry(r,r,1.5,56,1,true),flat(c,{transparent:true,opacity:.23,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}),0,.83,0)
      const fill=mesh(group,new T.CircleGeometry(r,56),flat(c,{transparent:true,opacity:.13,depthWrite:false}),0,.13,0)
      fill.rotation.x=-PI/2
    }
    const g=new T.Shape()
    g.moveTo(-1,-.45);g.lineTo(0,.4);g.lineTo(1,-.45);g.lineTo(1,.15);g.lineTo(0,1);g.lineTo(-1,.15);g.closePath()
    this.chips=new T.InstancedMesh(new T.ShapeGeometry(g),flat(0xffde3c,{transparent:true,opacity:.87,depthWrite:false}),16)
    this.chips.frustumCulled=false
    scene.add(this.chips)
    // X-ray silhouette keeps the driver legible when tucked under a roof.
    this.xray=mesh(scene,new T.RingGeometry(1.5,1.65,28),flat(0xffe451,{depthFunc:T.GreaterDepth,transparent:true,opacity:.84,depthWrite:false,side:T.DoubleSide}))
    this.xray.rotation.x=-PI/2
    this.xray.renderOrder=22
    this.reset()
  }
  reset(){
    this.leadX=this.leadZ=this.zoom=this.fx.shake=0
    this.fx.next=0
    this.fx.traces.length=this.fx.pool.length=0
  }
  resize(quality){
    const w=innerWidth,h=innerHeight
    this.w=w;this.h=h
    this.camera.aspect=w/h
    let max=[510000,1120000,2180000][quality]
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,Math.sqrt(max/w/h),[1.05,1.75,2.5][quality]))
    this.renderer.setSize(w,h,false)
    this.camera.updateProjectionMatrix()
  }
  actor(c,t,person=false,hero=false){
    let key=person?('person'+(hero?'hero':c.seed%12)):c.type+'_'+c.color
    let pool=this.pool.get(key)
    if(!pool){pool={i:0,items:[]};this.pool.set(key,pool)}
    let m=pool.items[pool.i++]
    if(!m){
      m=person?makePerson(hero,c.seed%12||0):makeCar(c.type,c.color)
      pool.items.push(m);this.scene.add(m)
    }
    m.visible=true
    m.position.set(c.x,.085,c.z);m.rotation.y=-c.a
    m.userData.update(t,c.speed,c.braking,c.steer||0)
    return m
  }
  route(g,menu,t){
    const p=g.p,q=g.target
    const near=!menu&&q&&dist(p,q)<68
    this.target.visible=!!(near&&!q.foot)
    this.foot.visible=!!(near&&q.foot)
    if(near){
      let dest=q.foot?this.foot:this.target
      dest.position.set(q.x,0,q.z)
      dest.userData.icon.position.set(0,3.4+Math.cos(t*4)*.42,0)
    }
    this.chips.count=0
    if(!menu&&q){
      const line=routeTo(p,q)
      const end=line.length
      if(g.next&&!q.foot&&!q.need)line.push(...routeTo(q,g.next))
      let from=p,next=5+(g.time*1.9)%4.6
      for(const [k,to] of line.entries()){
        const d=dist(from,to),a=angle(from,to)
        for(;next<d&&this.chips.count<16;next+=4.6){
          let x=from.x+Math.sin(a)*next,z=from.z-Math.cos(a)*next
          if(Math.hypot(q.x-x,q.z-z)<4.6)continue
          obj.position.set(x,.16,z);obj.rotation.set(-PI/2,-a,0,'YXZ');obj.scale.setScalar(k>=end?.42:.67);obj.updateMatrix()
          this.chips.setMatrixAt(this.chips.count++,obj.matrix)
        }
        next-=d;from=to
      }
      this.chips.instanceMatrix.needsUpdate=true
    }
    for(const {m,o} of this.objects){
      m.visible=!menu&&Math.abs(o.x-p.x)<65&&Math.abs(o.z-p.z)<47&&(o.i===undefined?g.shopCD<=0:!g.save.tapes.includes(o.i))
      if(m.visible)m.position.set(o.x,1.7+Math.sin(t*3+o.x)*.2,o.z)
    }
  }
  draw(g,t,dt,menu,garage=false,preview=null){
    const cam=this.camera,p=g.p
    for(let {items} of this.pool.values())for(let m of items)m.visible=false
    for(let pool of this.pool.values())pool.i=0
    this.xray.visible=!menu
    this.fx.lines.visible=this.fx.mesh.visible=!menu
    if(menu){
      const c=preview||{x:-5,z:8,type:g.save.model,color:paints[g.save.paint],a:0,speed:0}
      const hero=this.actor(c,t);hero.position.y=.014
      let a=(garage?-1.02:-.66)+Math.sin(t*.27)*.10
      let r=Math.max(1,1.97/cam.aspect)*(garage?6.7:5.92)
      cam.fov=43
      cam.position.set(c.x+Math.sin(a)*r,(garage?2.65:1.81)+.18*Math.sin(t*.4),c.z-Math.cos(a)*r)
      cam.lookAt(c.x,.86,c.z)
      cam.setViewOffset(this.w,this.h,this.w*(garage?.2:-.219),this.h*(garage?.065:.07),this.w,this.h)
      this.scene.fog.near=10;this.scene.fog.far=64
      this.city.update(c.x,c.z,t,dt)
    }else{
      const smooth=1-Math.exp(-dt*4.4)
      this.leadX+=(clamp(p.vx*.34,-13,13)-this.leadX)*smooth
      this.leadZ+=(clamp(p.vz*.28,-10,10)-this.leadZ)*smooth
      this.zoom+=((p.onFoot?-6:Math.abs(p.speed)*.4+(p.boosting?3.2:0))-this.zoom)*smooth
      const x=p.x+this.leadX,z=p.z+this.leadZ-1.38
      const y=(32.5+this.zoom)*Math.max(1,1.48/cam.aspect)
      cam.clearViewOffset()
      cam.fov=48
      cam.position.set(x+(Math.random()-.5)*this.fx.shake,y,z+y*.452)
      cam.lookAt(x,0,z+(Math.random()-.5)*this.fx.shake)
      cam.updateProjectionMatrix()
      this.scene.fog.near=54;this.scene.fog.far=125
      this.city.update(x,z,t,dt)
      this.actor(p,t,p.onFoot,true)
      this.xray.position.set(p.x,2.1,p.z)
      this.xray.scale.setScalar(p.onFoot?.63:1.12)
      for(const list of [g.traffic.cars,g.parked,g.cops,g.traffic.people]){
        const walking=list===g.traffic.people
        for(let c of list){
          if(Math.abs(c.x-x)>73||Math.abs(c.z-z)>47)continue
          this.actor(c,t,walking)
        }
      }
      this.fx.update(p,g.time,dt)
    }
    this.route(g,menu,t)
    this.renderer.render(this.scene,cam)
  }
  project(x,z,y=1.5){
    const v=this.screen.set(x,y,z).project(this.camera)
    return [(.5+v.x*.5)*this.w,(.5-v.y*.5)*this.h]
  }
}
