import {clamp,dist,shops,tapes,grid} from './jobs.js'
import {routeTo} from './sim.js'
export class CityMap{
  constructor(buildings){
    const map=this.base=document.createElement('canvas')
    map.width=map.height=1440
    const c=map.getContext('2d')
    c.scale(3,3);c.translate(240,240)
    c.fillStyle='#153552';c.fillRect(-240,-240,480,480)
    c.fillStyle='#10192a';c.fillRect(-226,-226,452,452)
    c.lineWidth=16;c.strokeStyle='#405575'
    c.beginPath()
    for(let i=-216;i<=216;i+=54){
      c.moveTo(i,-224);c.lineTo(i,224)
      c.moveTo(-224,i);c.lineTo(224,i)
    }
    c.stroke()
    c.fillStyle='#243552'
    for(let b of buildings)if(!b.prop)c.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
  }
  draw(canvas,g,full=false){
    const ctx=canvas.getContext('2d'),p=g.p,len=canvas.width
    const span=full?480:148
    const scale=len/span
    ctx.setTransform(scale,0,0,scale,scale*(span/2-(full?0:p.x)),scale*(span/2-(full?0:p.z)))
    ctx.fillStyle='#153552';ctx.fillRect(-350,-350,700,700)
    ctx.drawImage(this.base,-240,-240,480,480)
    const blip=(c,x,z,r)=>{
      ctx.fillStyle=c;ctx.strokeStyle='#091329';ctx.lineWidth=full?1.6:1.2
      ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();ctx.stroke()
    }
    if(g.target&&g.next){
      ctx.strokeStyle='#ffe578ad';ctx.lineWidth=full?3:2.7;ctx.setLineDash([5,5])
      ctx.beginPath();ctx.moveTo(g.target.x,g.target.z)
      for(let v of routeTo(g.target,g.next))ctx.lineTo(v.x,v.z)
      ctx.stroke();ctx.setLineDash([])
      blip('#a18036',g.next.x,g.next.z,full?5:4)
    }
    if(g.target){
      ctx.strokeStyle='#ffda32';ctx.lineWidth=full?4:3.8;ctx.lineCap='round';ctx.lineJoin='round'
      ctx.beginPath();ctx.moveTo(p.x,p.z)
      for(let v of routeTo(p,g.target))ctx.lineTo(v.x,v.z)
      ctx.stroke()
      blip(g.target.foot?'#51edff':'#ffda32',g.target.x,g.target.z,full?7:6)
    }
    if(!full){
      for(const c of g.traffic.cars) if(dist(c,p)<80) blip('#9ab1d7',c.x,c.z,2.6)
      if(p.onFoot)for(const c of g.parked) if(dist(c,p)<80)blip('#f5f7ff',c.x,c.z,3)
    }
    for(const c of g.cops)blip('#ff344f',c.x,c.z,full?6.5:5)
    for(const c of tapes)if(!g.save.tapes.includes(c.i))blip('#ed70ff',c.x,c.z,full?5.6:4.4)
    for(const c of shops){
      blip('#55efc5',c.x,c.z,full?7:5.8)
      ctx.fillStyle='#123345'
      ctx.fillRect(c.x-3.6,c.z-1,7.2,2);ctx.fillRect(c.x-1,c.z-3.6,2,7.2)
    }
    ctx.save()
    ctx.translate(p.x,p.z);ctx.rotate(p.a)
    if(full)ctx.scale(1.48,1.48)
    ctx.lineWidth=2.2;ctx.strokeStyle='#031322';ctx.fillStyle='#fff'
    ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(7,8);ctx.lineTo(0,5);ctx.lineTo(-7,8);ctx.closePath()
    ctx.fill();ctx.stroke();ctx.restore()
  }
  flag(e,canvas){
    const rect=canvas.getBoundingClientRect()
    let x=clamp((e.clientX-rect.left)/rect.width*480-240,-221,221),z=clamp((e.clientY-rect.top)/rect.height*480-240,-221,221)
    if(Math.abs(grid(x)-x)<Math.abs(grid(z)-z))x=grid(x)
    else z=grid(z)
    return {x,z,name:'내 목적지'}
  }
}
