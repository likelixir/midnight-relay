import test from 'node:test'
import assert from 'node:assert/strict'
import {Game, routeTo} from '../src/sim.js'
import {cars, clamp, defaults, dist, grid, jobs, shops, tapes} from '../src/jobs.js'

const dt = 1/60
const idle = {stick:null, steer:0, gas:0, brake:0, hand:false, boost:false}
function tick(game, frames, input={}) {
  const controls = {...idle,...input}
  for(let n=0; n<frames; n++) game.update(dt,controls)
}

function setup(index=-1, {traffic=false, buildings=[], save=defaults()}={}) {
  const events = []
  const game = new Game(save,buildings,(event,data)=>events.push({event,data}))
  game.reset(index)
  if(!traffic) {
    game.traffic.cars.length = 0
    game.traffic.people.length = 0
  }
  return {game,events}
}

// Approximate solid blocks keep the test driver on real roads without WebGL.
const blocks = []
for(let i=-4;i<4;i++) for(let j=-4;j<4;j++)
  blocks.push({x:i*54+27,z:j*54+27,w:33,d:33})

// Follow the street centre until close enough to pull to the curb.
// The only controls used by the driver are stick, brake and interact.
function steer(p,goal) {
  const path=routeTo(p,goal)
  const q=path.length>1 && dist(p,path[0])<8 ? path[1] : path[0]
  let dx=q.x-p.x, dz=q.z-p.z
  if(!p.onFoot) {
    if(Math.abs(dz)>13 && Math.abs(dx)<11) dx=grid(q.x)-p.x
    if(Math.abs(dx)>13 && Math.abs(dz)<11) dz=grid(q.z)-p.z
    if(Math.abs(dz)>14 && Math.abs(dx)<10) dz=clamp(dz,-13,13)
    if(Math.abs(dx)>14 && Math.abs(dz)<10) dx=clamp(dx,-13,13)
  }
  const len=Math.hypot(dx,dz)||1
  return {x:dx/len,z:dz/len}
}

function runMission(game) {
  const detour=[]
  const p=game.p
  for(let i=0; !game.ended && i<game.job.limit*60; i++) {
    const t=game.target
    // Take a lap before returning if the checkpoint requires losing the pursuit.
    if(t.clear && game.heat && dist(t,p)<85 && !detour.length) {
      const {x,z}=t
      detour.push(t,{x:x-108,z},{x:x-108,z:z-108},{x,z:z-108})
    }
    if(detour.length && dist(detour[0],p)<8.5) detour.shift()
    const goal=detour[0]||t
    const d=dist(p,goal)
    const onSite=goal.foot||goal.need
    const readyToBoard=p.onFoot && (!onSite || (goal.need && game.nearest?.type===goal.need))
    const readyToExit=!p.onFoot && onSite && d<7 && Math.abs(p.speed)<2
    if(readyToBoard || readyToExit) {
      game.interact()
      tick(game,8)
      continue
    }
    const brake=Number(Boolean(onSite && !p.onFoot && d<p.speed*p.speed/50+5))
    tick(game,1,{stick:steer(p,goal),brake})
  }
}

for(const [index,job] of jobs.entries()) {
  test('Drive mission '+(index+1)+' · '+job.title,()=>{
    // Include moving city traffic for the opening mission. Later runs isolate
    // course timing, parking, police, special vehicles and pedestrian handoffs.
    const {game,events}=setup(index,{buildings:blocks,traffic:index===0})
    runMission(game)
    const ends=events.filter(e=>e.event==='end')
    assert.equal(ends.length,1)
    const result=ends[0].data
    assert.ok(result.won,'step '+game.step+': '+result.reason)
    assert.equal(game.step,job.route.length)
    assert.ok(game.elapsed>0 && game.elapsed<job.limit)
    assert.ok(result.pay>=job.pay)
    assert.ok(game.save.money>=result.pay)
    assert.equal(game.save.records[index].time,game.elapsed)
    assert.equal(game.save.records[index].stars,result.stars)
    if(job.special) assert.equal(game.p.type,job.special)
    if(job.route.some(t=>t.foot)) assert.ok(events.some(e=>e.event==='sound' && e.data==='exit'))
    if(job.route.some(t=>t.heat)) assert.ok(events.some(e=>e.event==='sound' && e.data==='alert'))
    const money=game.save.money
    tick(game,60,{gas:1})
    assert.equal(game.save.money,money)
  })
}

test('The timer waits for input and expiry awards nothing',()=>{
  const {game,events}=setup(0)
  tick(game,180)
  assert.equal(game.elapsed,0)
  assert.equal(game.clock,game.job.limit)
  tick(game,1,{gas:1})
  tick(game,60*game.job.limit)
  assert.equal(events.find(e=>e.event==='end').data.won,false)
  assert.equal(game.clock,0)
  assert.equal(game.save.money,0)
  assert.equal(game.save.records.length,0)
})

test('A moving driver cannot exit. Re-entering preserves vehicle health',()=>{
  const {game}=setup()
  const parked=game.parked.length
  game.p.hp=63
  tick(game,50,{gas:1})
  game.interact()
  assert.equal(game.p.onFoot,false)
  tick(game,20,{brake:1})
  game.interact()
  assert.equal(game.p.onFoot,true)
  assert.equal(game.parked.length,parked+1)
  game.interact()
  assert.equal(game.p.onFoot,false)
  assert.equal(game.parked.length,parked)
  assert.equal(game.p.hp,63)
})

test('Fragile cargo takes collision damage and the wall blocks passage',()=>{
  const index=jobs.findIndex(job=>job.fragile)
  const [x,z]=jobs[index].start
  const {game,events}=setup(index,{buildings:[{x:x+22,z,w:4,d:20}]})
  tick(game,140,{gas:1})
  assert.ok(game.p.x<=x+20)
  assert.ok(game.p.hp<100)
  assert.ok(game.cargo<game.p.hp)
  assert.ok(game.hits>0)
  assert.ok(events.some(e=>e.event==='impact'))
})

test('Free drive collectibles pay once across restarts. Service stations refill both meters',()=>{
  const {game}=setup()
  Object.assign(game.p,{x:tapes[0].x,z:tapes[0].z})
  tick(game,3)
  const reward=game.save.money
  assert.ok(reward>0)
  game.reset()
  Object.assign(game.p,{x:tapes[0].x,z:tapes[0].z})
  tick(game,3)
  assert.deepEqual(game.save.tapes,[tapes[0].i])
  assert.equal(game.save.money,reward)
  Object.assign(game.p,shops[0],{hp:20,boost:0})
  tick(game,1)
  assert.equal(game.p.hp,100)
  assert.equal(game.p.boost,100)
})

test('A driver can escape a pursuit by maintaining speed',()=>{
  const {game}=setup()
  game.wanted(1)
  tick(game,1,{boost:true})
  assert.ok(game.cops.length)
  const duration=Math.ceil((game.escapeGoal+.2)*60)
  tick(game,100,{boost:true})
  tick(game,duration-100,{gas:1})
  assert.equal(game.heat,0)
  assert.equal(game.cops.length,0)
  assert.ok(game.save.money>0)
})

test('A stationary driver is caught. Restart clears the pursuit',()=>{
  const {game,events}=setup()
  game.wanted(1)
  tick(game,720)
  assert.equal(game.ended,true)
  assert.equal(events.find(e=>e.event==='end').data.won,false)
  game.reset()
  assert.equal(game.ended,false)
  assert.equal(game.cops.length,0)
  assert.equal(game.heat,0)
  assert.equal(game.caught,0)
})

test('Nitro consumes charge and turning with the handbrake earns drift credits',()=>{
  const {game}=setup()
  tick(game,50,{boost:true})
  assert.ok(game.p.boost<100)
  const charge=game.p.boost
  tick(game,24,{steer:1,hand:true})
  assert.ok(game.p.drifting)
  assert.ok(game.p.boost>charge)
  tick(game,60)
  assert.ok(game.save.money>0)
})

test('Moving traffic remains on the city grid with valid poses',()=>{
  const {game}=setup(-1,{traffic:true})
  const lead=game.traffic.cars[0], start={...lead}
  tick(game,180)
  assert.ok(dist(start,lead)>1)
  for(const actor of [...game.traffic.cars,...game.traffic.people]) {
    assert.ok(Number.isFinite(actor.a))
    assert.ok(Math.max(Math.abs(actor.x),Math.abs(actor.z))<=226)
    assert.ok(Math.min(Math.abs(grid(actor.x)-actor.x),Math.abs(grid(actor.z)-actor.z))<10.5)
  }
})

test('No mission starts inside a traffic car or obstacle',()=>{
  for(const [i,job] of jobs.entries()) {
    const {game}=setup(i,{traffic:true,buildings:blocks})
    const start={...game.p}
    tick(game,60)
    assert.equal(dist(start,game.p),0,job.title)
    assert.equal(game.p.hp,100)
    assert.equal(game.clock,job.limit)
  }
})

test('Holding the accelerator after nitro returns a tuned car to its unboosted speed',()=>{
  const save={...defaults(),model:'turbo',engine:3}
  const {game}=setup(-1,{save})
  const normal=cars.turbo.max+save.engine*1.7
  tick(game,120,{boost:true})
  assert.ok(game.p.speed>normal+3)
  tick(game,60,{gas:1})
  assert.ok(Math.abs(game.p.speed-normal)<0.5)
})

test('A slower clean replay improves stars without replacing the best time',()=>{
  const {game}=setup(0,{buildings:blocks})
  game.save.records[0]={time:5,stars:1}
  runMission(game)
  assert.ok(game.elapsed>5)
  assert.deepEqual(game.save.records[0],{time:5,stars:3})
})

test('Endless gates remain on the road, extend the timer and persist the record',()=>{
  const {game,events}=setup(-2)
  for(let i=1;i<=200;i++){
    const gate=game.target, next=game.next
    assert.ok(Math.max(Math.abs(gate.x),Math.abs(gate.z))<=216)
    assert.ok([108,162].includes(dist(gate,next)))
    assert.ok(gate.x===next.x||gate.z===next.z)
    game.clock=4
    game.p.x=gate.x;game.p.z=gate.z
    tick(game,1,{gas:1})
    assert.ok(game.clock>8)
    assert.equal(game.target,next)
    assert.equal(game.step,i)
    if(i%4===0)assert.ok(game.heat)
  }
  game.clock=.01
  tick(game,1)
  assert.equal(events.find(e=>e.event==='end').data.won,false)
  game.reset(-2)
  assert.equal(game.save.best,200)
  assert.equal(game.save.records.length,0)
  assert.equal(game.step,0)
})

test('Directional touch controls slow the car when the stick is released',()=>{
  const {game}=setup()
  tick(game,90,{stick:{x:0,z:-1}})
  assert.ok(game.p.speed>17)
  tick(game,70)
  assert.equal(game.p.speed,0)
  tick(game,40,{brake:1})
  assert.ok(game.p.speed<0)
})

import {offers,accept} from '../src/dispatch.js'
test('Late-night requests generate three playable trips, handle timers and preserve free drive',()=>{
  const {game}=setup()
  for(let i=0;i<80;i++){
    const list=offers(game.p)
    assert.equal(list.length,3)
    assert.equal(new Set(list.map(o=>o.from.place)).size,3)
    for(const o of list)assert.ok(o.limit>40&&dist(o.to,o.from)>100)
    Object.assign(game.p,list[0].from)
  }
  const [cab,delivery,escape]=offers(game.p)
  accept(game,cab)
  Object.assign(game.p,cab.from,{type:'taxi'})
  tick(game,1)
  assert.equal(game.target.place,cab.to.place)
  Object.assign(game.p,cab.to)
  tick(game,1)
  assert.equal(game.save.money,cab.pay+180)
  assert.equal(game.save.deliveries,1)
  assert.equal(game.order,null)
  accept(game,delivery)
  Object.assign(game.p,delivery.from)
  tick(game,1)
  game.order.damage=3
  tick(game,1)
  assert.equal(game.order,null)
  accept(game,escape)
  Object.assign(game.p,escape.from)
  tick(game,1)
  assert.equal(game.heat,2)
  game.order.seconds=.01
  tick(game,1)
  assert.equal(game.order,null)
  assert.equal(game.ended,false)
})

import {readFileSync} from 'node:fs'
const city=JSON.parse(readFileSync(new URL('../baked/buildings.json',import.meta.url),'utf8'))
test('Drive every mission against the baked city colliders and live traffic',()=>{
  for(const [index,job] of jobs.entries()){
    const {game,events}=setup(index,{traffic:true,buildings:city})
    // Deterministic departures sample different phases of the traffic lights.
    const delay=[0,0,0,0,0,15,0,15,60,30][index]
    tick(game,delay)
    runMission(game)
    const result=events.find(e=>e.event==='end')?.data
    assert.ok(result?.won,job.title+' failed at '+game.step+' · '+result?.reason)
  }
})
