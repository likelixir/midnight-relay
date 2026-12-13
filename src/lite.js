// Alternate renderer for WebViews without WebGL2. Its town, cars and title
// are pre-rendered from the same Three.js scene, with the same world scale.
import buildings from '../baked/buildings.json'
import {paints,shops,tapes,dist,angle} from './jobs.js'
import {routeTo} from './sim.js'
const TAU=2*Math.PI
const rows=['comet','compact','taxi','van','turbo','police']
const nearestPaint=new Map()
function swatch(hex){
  if(nearestPaint.has(hex))return nearestPaint.get(hex)
  const diff=c=>[0,8,16].reduce((n,k)=>n+(((c>>k)&255)-((hex>>k)&255))**2,0)
  const best=paints.map(diff).reduce((best,d,i)=>d<diff(paints[best])?i:best,0)
  nearestPaint.set(hex,best)
  return best
}
async function load(src){
  const img=new Image()
  img.src=src
  await img.decode()
  return img
}
function disc(c,x,z,r,col){
  c.beginPath();c.arc(x,z,r,0,TAU);c.fillStyle=col;c.fill()
}
function glow(c,x,z,r,hue){
  let fill=c.createRadialGradient(x,z,0,x,z,r)
  fill.addColorStop(0,hue+'ac');fill.addColorStop(1,hue+'00')
  c.fillStyle=fill;c.fillRect(x-r,z-r,r*2,r*2)
}
export class LiteView{
  constructor(canvas){
    this.canvas=canvas
    this.ctx=canvas.getContext('2d',{alpha:false})
    this.buildings=buildings
    this.fx={impact:p=>this.burst(p,'#fe7046'),checkpoint:p=>this.burst(p,'#ffdb39')}
    this.reset()
  }
  async prepare(){
    ;[this.cover,this.sheet,this.town]=await Promise.all(['cover','cars','city'].map(name=>load(name+'.webp')))
  }
  resize(quality){
    this.w=innerWidth;this.h=innerHeight
    this.ratio=Math.min(devicePixelRatio,Math.sqrt([430000,910000,1650000][quality]/this.w/this.h))
    this.canvas.width=this.w*this.ratio;this.canvas.height=this.h*this.ratio
  }
  reset(){
    this.x=this.z=0;this.scale=1
    this.leadX=this.leadZ=this.zoom=0;this.sparks=[]
  }
  burst(p,color){
    for(let i=0;i<22;i++)this.sparks.push({x:p.x,z:p.z,a:Math.random()*TAU,life:.27+Math.random()*.3,color})
  }
  project(x,z){return [(x-this.x)*this.scale+this.w/2,(z-this.z)*this.scale+this.h/2]}
  car(c,t,show=false){
    const a=this.ctx
    a.save();a.translate(c.x,c.z);a.rotate(c.a)
    for(const sign of [-1,1]){
      if(!show){
        let gradient=a.createLinearGradient(0,-2,0,-9)
        gradient.addColorStop(0,'#98eeff7f');gradient.addColorStop(1,'#98eeff00')
        a.fillStyle=gradient;a.beginPath();a.moveTo(.7*sign-.35,-2);a.lineTo(.7*sign+.35,-2)
        a.lineTo(2+.7*sign,-9);a.lineTo(-2+.7*sign,-9);a.fill()
      }
      if(c.braking)glow(a,.67*sign,2.3,1.6,'#fe324a')
      if(c.boosting){
        glow(a,.67*sign,2.9,2.6,'#37e9ff')
        a.fillStyle='#aaffff';a.fillRect(.67*sign-.15,2,.3,1.8+Math.cos(t*40)*.5)
      }
    }
    if(!show){a.fillStyle='#0009';a.fillRect(-1.12,-2.12,2.24,4.5)}
    a.drawImage(this.sheet,swatch(c.color)*128,rows.indexOf(c.type)*192,128,192,-2,-3,4,6)
    if(c.type==='police')glow(a,0,0,4,t*5%1>.5?'#ff0038':'#459aff')
    a.restore()
  }
  person(o,t,hero){
    const a=this.ctx
    const phase=Math.sin(t*10)*Math.min(.36,o.speed*.15)
    a.save();a.translate(o.x,o.z);a.rotate(o.a)
    disc(a,.04,.23,.55,'#050b1ca0')
    a.fillStyle=hero?'#ffcf24':['#5adfd9','#ef8e78','#9a8bff','#eddddd'][o.seed%4]
    a.fillRect(-.4,-.21,.8,.45)
    for(const side of [1,-1])a.fillRect(side*.4-.12,phase*side-.14,.24,.29)
    disc(a,0,-.11,.26,'#16132a')
    a.restore()
  }
  draw(g,t,dt,menu,garage,preview){
    const a=this.ctx,r=this.ratio,w=this.w,h=this.h,p=g.p
    a.setTransform(r,0,0,r,0,0)
    a.fillStyle='#102540';a.fillRect(0,0,w,h)
    if(menu){
      const size=Math.max(w/2,h)
      a.drawImage(this.cover,(w-size*2)*.82,(h-size)*.47,size*2,size)
      if(garage){
        a.fillStyle='#090e22ed';a.fillRect(0,0,w,h)
        const sc=Math.min(h*.116,w*.087)
        a.translate(w*.285,h*.5);a.scale(sc,sc)
        glow(a,0,0,4.3,'#31799f')
        a.lineWidth=.035;a.strokeStyle='#81f6ffab';a.beginPath();a.arc(0,0,3.09,0,TAU);a.stroke()
        this.car({...preview,x:0,z:0,a:t*.33},t,true)
      }
      return
    }
    const f=1-Math.exp(-dt*4.4)
    this.leadX+=(p.vx*.29-this.leadX)*f
    this.leadZ+=(p.vz*.25-this.leadZ)*f
    this.zoom+=((p.onFoot?-6:Math.abs(p.speed)*.37)-this.zoom)*f
    this.x=p.x+this.leadX;this.z=p.z+this.leadZ
    this.scale=Math.min(h,w/1.45)/(34+this.zoom)
    a.translate(w/2,h/2);a.scale(this.scale,this.scale);a.translate(-this.x,-this.z)
    a.drawImage(this.town,-256,-256,512,512)
    if(g.target){
      const q=g.target,color=q.foot?'#55f8ff':'#ffdd38'
      let from=p
      a.fillStyle=color
      for(const to of routeTo(p,q)){
        const d=dist(from,to)
        a.save();a.translate(from.x,from.z);a.rotate(angle(from,to))
        for(let i=4+t*2%5;i<Math.min(d,86);i+=5){
          a.beginPath();a.moveTo(-.74,-i+.42);a.lineTo(0,-i-.43);a.lineTo(.74,-i+.42)
          a.lineTo(0,-i+.02);a.closePath();a.fill()
        }
        a.restore();from=to
      }
      disc(a,q.x,q.z,q.foot?2.4:4.4,color+'40')
      a.lineWidth=.27;a.strokeStyle=color;a.stroke()
      disc(a,q.x,q.z,.84+.12*Math.cos(5*t),color)
    }
    for(const o of [...g.traffic.cars,...g.parked,...g.cops])if(dist(o,p)<82)this.car(o,t)
    for(const o of g.traffic.people)if(dist(o,p)<72)this.person(o,t,false)
    for(const o of shops)if(g.shopCD<=0){
      disc(a,o.x,o.z,1.2,'#5cf6d4');a.fillStyle='#151b33'
      a.fillRect(o.x-.78,o.z-.22,1.56,.44);a.fillRect(o.x-.22,o.z-.78,.44,1.56)
    }
    for(const o of tapes)if(!g.save.tapes.includes(o.i)){
      disc(a,o.x,o.z,1.2,'#f682ff');a.strokeStyle='#210f32';a.lineWidth=.22
      a.strokeRect(o.x-.73,o.z-.4,1.46,.8)
    }
    if(p.onFoot)this.person(p,t,true)
    else this.car(p,t)
    this.sparks=this.sparks.filter(o=>{
      o.x+=Math.cos(o.a)*9*dt;o.z+=Math.sin(o.a)*9*dt;o.life-=dt
      a.fillStyle=o.color;a.fillRect(o.x,o.z,.23,.23);return o.life>0
    })
  }
}
