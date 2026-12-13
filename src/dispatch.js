import {clamp,dist,money} from './jobs.js'

// Free-drive requests combine a nearby pickup and a cross-town trip. The
// dispatcher never offers a place where the car is already parked.
const stops=[
  ['중앙역',-54,-24],['해무시청',0,-78],['라임 편의점',2,20],
  ['서림공원',-108,82],['서림 북문',-162,-31],['서림 주택가',-190,0],
  ['북항 호텔',-32,-162],['북항 전망대',82,-216],['북항 터미널',-162,-139],
  ['동문 사거리',162,0],['동문 노래방',135,-54],['야시장 입구',108,32],
  ['부두 정문',-54,132],['창고 3동',-133,162],['남부 선착장',162,188],
  ['해안 전망대',30,216],['낚시 공원',-216,135],['동문 해안로',216,-136]
].map(([place,x,z])=>({x,z,place}))
const jobs=[
  {name:'심야 픽업',goal:'승객 탑승',drop:'승객 하차',pay:340,detail:'승객을 태우고 목적지에서 정차하세요. 택시로 도착하면 보너스가 붙습니다.'},
  {name:'정밀 배송',goal:'장비 수령',drop:'장비 전달',pay:470,detail:'장비를 수령한 뒤 강한 충돌이 세 번 발생하면 의뢰가 취소됩니다.'},
  {name:'비밀 운송',goal:'테이프 수령',drop:'비밀 접선',pay:620,detail:'수령 즉시 추격이 시작됩니다. 따돌린 뒤 목적지에 도착하세요.'}
]
const choose=list=>list[Math.floor(Math.random()*list.length)]
const distance=(p,q)=>Math.abs(p.x-q.x)+Math.abs(p.z-q.z)

export function offers(p){
  const sources=stops.filter(o=>dist(o,p)>42).sort((a,b)=>dist(a,p)-dist(b,p)).slice(0,6)
  return jobs.map((j,type)=>{
    const from=sources.splice(Math.floor(Math.random()*sources.length),1)[0]
    const to=choose(stops.filter(o=>distance(o,from)>195&&distance(o,from)<460))
    const len=distance(from,p)+distance(from,to)
    const limit=clamp(Math.ceil(len/45)*5+15,48,100)
    const pay=j.pay+10*Math.floor(len/45)
    return {...j,type,from,to,limit,pay}
  })
}
export function accept(g,offer){
  g.flag=null
  g.order={...offer,leg:0,damage:0,wait:0,seconds:offer.limit,
    target:{...offer.from,name:offer.goal+' · '+offer.from.place}}
  g.sound('accept')
  g.msg(offer.type===0?'노란 원 안에서 브레이크를 밟으세요':'노란 표식을 따라가세요')
}
export function updateOrder(g,dt){
  const o=g.order,p=g.p
  if(!o)return
  o.seconds=Math.max(0,o.seconds-dt)
  const fail=o.seconds===0?'제한 시간 초과':o.damage>=3?'장비 파손':''
  if(fail){
    g.sound('fail');g.msg('의뢰 종료  ·  '+fail)
    g.order=null;return
  }
  const onSite=dist(p,o.target)<(o.type===0?7.5:8.5)
  o.wait-=dt
  if(!onSite)return
  let msg=''
  if(p.onFoot)msg='차량에 탑승하세요'
  else if(o.type===0&&Math.abs(p.speed)>4)msg='승객을 위해 정차하세요'
  else if(o.leg&&o.type===2&&g.heat)msg='추격을 따돌린 후 돌아오세요'
  if(msg){
    if(o.wait<=0){g.msg(msg,1.4);o.wait=1.7}
    return
  }
  if(!o.leg){
    o.leg=1;o.target={...o.to,name:o.drop+' · '+o.to.place}
    p.boost=Math.min(100,p.boost+22)
    g.sound('checkpoint');g.emit('pass')
    if(o.type===2)g.wanted(2)
    else g.msg(o.type===0?'승객 탑승  ·  '+o.to.place+'까지 운행하세요':'장비 수령  ·  충돌에 주의하세요')
  }else{
    const taxiBonus=o.type===0&&p.type==='taxi'?180:0
    const reward=o.pay+taxiBonus
    g.save.deliveries++
    g.order=null
    g.credit(reward);g.sound('win');g.emit('pass')
    g.msg(o.name+' 완료  +₩'+money(reward)+(taxiBonus?'  ·  택시 보너스 포함':''),2.5)
  }
}
