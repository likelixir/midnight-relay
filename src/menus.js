import {jobs,cars,paints,money,two,tuneCost,upgrades,district,tapes} from './jobs.js'
import {icon} from './icons.js'
const btn=(act,body,cls='slate',disabled=false)=>'<button class="'+cls+'" data-act="'+act+'" '+(disabled?'disabled':'')+'>'+body+'</button>'
const round=(act,ico,alt)=>'<button class="round" data-act="'+act+'" aria-label="'+alt+'">'+icon(ico)+'</button>'
const close=round('back','close','닫기')
const go=(act,name)=>btn(act,name+icon('forward'),'go')
const cap=text=>'<div class="smallcap">'+text+'</div>'
const win=(title,content,cls='',exit=close)=>'<section class="window '+cls+'">'+exit+'<h2>'+title+'</h2>'+content+'</section>'
const stats=(...vals)=>'<div class="row stats">'+vals.map(([name,val])=>'<div><p>'+name+'</p><strong>'+val+'</strong></div>').join('')+'</div>'
const cash=n=>'<span class="cash">₩ '+money(n)+'</span>'
const stars=n=>'<div class="stars">'+[0,1,2].map((i)=>i<n?icon('star').replace('<svg','<svg class="good"'):icon('star')).join('')+'</div>'
export function home(s){
  const finished=s.records.length===jobs.length
  return '<div class="top-buttons">'+round('guide','book','게임 방법')+round('settings','settings','설정')+'</div>'+
    '<div class="home-wrap"><div class="logo"><div class="logo-top"><i class="check"></i>미드나잇 릴레이</div>'+
    '<strong>MIDNIGHT</strong><strong class="big">RELAY</strong><div class="slashes"><i></i><i></i><i></i></div></div>'+
    btn(finished?'jobs':'campaign',(finished?'미션 다시 도전':s.records.length?'이어서 운행':'운행 시작')+'<small>'+two(Math.min(jobs.length,s.records.length+1))+' / '+jobs.length+'</small>'+icon('forward'),'go')+
    '<div class="actions">'+btn('free',icon('map')+'자유 주행')+btn('garage',icon('garage')+'차고')+btn('jobs',icon('flag')+'미션')+'</div></div>'+
    '<div class="home-footer">98.6 FM<em></em><span>해무시</span></div>'
}
export function jobList(s){
  return win('미션 선택',btn('rushInfo','무한 릴레이　'+icon('bolt'),'challenge')+'<div class="jobs">'+jobs.map((j,i)=>btn('job'+i,'<b>'+two(i+1)+'</b>'+j.title+'<span>'+(s.records[i]?stars(s.records[i].stars):s.records.length===i?'도전':'잠김')+'</span>',s.records.length===i?'slate current':'slate',i>s.records.length)).join('')+'</div>'+
    '<small class="note">미션을 완료하면 다음 운행이 열립니다. 획득한 별  '+s.records.reduce((a,r)=>a+(r?.stars||0),0)+' / 30</small>','joblist')
}
export function rush(s){
  return '<div class="window brief">'+close+cap('ENDLESS  /  98.6 FM')+'<h2>무한 릴레이</h2>'+
   '<p class="sub">시간이 끝나기 전에 게이트를 통과하세요. 통과할 때마다 시간이 늘고 보상이 쌓입니다. 네 번마다 추격대가 출동합니다.</p>'+
   stats(['시작 시간','32초'],['시간 보너스','5~10초'],['최고 기록',s.best+'개'])+
   '<div class="actions">'+btn('garage',icon('garage')+'차고')+go('rush','도전 시작')+'</div></div>'
}
export function brief(i,s){
  const j=jobs[i]
  return '<div class="window brief">'+close+cap('MISSION  '+two(i+1)+'  /  10')+'<h2>'+j.title+'</h2>'+
   '<p class="sub">'+icon('radio')+j.intro+'</p>'+
   stats(['운행 유형',j.kind],['제한 시간',j.limit+'초'],['기본 보상','₩'+money(j.pay)])+
   '<div class="actions">'+btn('garage',icon('garage')+'차고')+go('start','출발')+'</div>'+
   (s.records[i]?'<small class="note">최단 시간 '+s.records[i].time.toFixed(1)+'초</small>':'')+'</div>'
}
export function summary(g,res){
  const {won,pay,stars:n,reason}=res,final=g.index===jobs.length-1
  if(g.rush)return '<section class="window summary">'+cap('ENDLESS  /  RESULT')+
    '<h2>게이트 '+g.step+'개 통과</h2><p class="sub">'+reason+'</p>'+
    stats(['운행 시간',g.elapsed.toFixed(1)+'초'],['최고 기록',g.save.best+'개'],['획득 금액','₩'+money(g.banked)])+
    '<div class="actions">'+btn('home','메인')+btn('garage',icon('garage')+'차고')+go('retry','재도전')+'</div></section>'
  return '<section class="window summary">'+cap(won?final?'ON AIR  /  98.6 FM':'MISSION COMPLETE':'RUN OVER')+
    '<h2>'+(won?(final?'해무시, 다시 생방송!':reason+' 완료'):reason)+'</h2>'+
    (won?stars(n):'')+
    (final&&won?'<p class="sub">“들리나요? 오늘 밤, 이 노래를 당신에게 보냅니다.”</p>':'')+
    stats(['운행 시간',g.elapsed.toFixed(1)+'초'],['충돌',g.hits+'회'],['획득 금액','₩'+money(g.banked)])+
    (g.job?'<div class="note">완주 ★　제한 시간의 60% 안에 완주 ★　충돌 2회 이하 ★</div>':'')+
    '<div class="actions">'+btn('home','메인')+btn('garage',icon('garage')+'차고')+
    go(won?(final?'free':'next'):'retry',won?(final?'자유 주행':'다음 미션'):'재도전')+'</div></section>'
}
export function pause(g){
  return win('일시 정지',go('back','계속하기')+'<div class="menu-list">'+
    btn('map',icon('map')+'지도')+btn('settings',icon('settings')+'설정')+btn('guide',icon('book')+'조작 방법')+
    btn('retry',icon('flag')+'다시 시작')+btn('home',icon('back')+'메인으로')+
    (g.job||g.rush?btn('free',icon('car')+'자유 주행'):btn('jobs',icon('flag')+'미션 선택'))+'</div><p class="sub note">완료한 미션, 수집품, 보유 금액은 자동으로 저장됩니다.</p>','pause')
}
export function settings(s){
  return win('설정','<div class="menu-list">'+[
    ['steering','조이스틱',s.steering?'좌우 조향 + 페달':'방향 지정 + 자동 가속'],
    ['quality','그래픽',['절전','표준','고화질'][s.quality]],
    ['music','배경 음악',s.music?'켜짐':'꺼짐'],
    ['sfx','효과음',s.sfx?'켜짐':'꺼짐']
  ].map(([id,label,val])=>btn(id,label+'<span>'+val+'</span>'+icon('next'))).join('')+'</div>'+
  '<p class="note">항목을 눌러 변경하세요. 화면이 끊기면 절전 모드를 사용해 보세요.</p>')
}
export function guide(){
  return win('운행 가이드','<div class="tips">'+[
    ['car','조이스틱과 페달','왼쪽 스틱을 밀면 그 방향으로 달려요. 오른쪽 노란 페달은 직진 가속, 옆 페달은 제동과 후진입니다.'],
    ['bolt','드리프트와 니트로','미끄러지는 차 버튼을 누르며 코너를 돌면 니트로가 충전돼요. 번개 버튼으로 가속하세요.'],
    ['door','걸어서 이동하기','멈춘 뒤 하차하면 스틱으로 걸을 수 있어요. 주차된 차 옆에서 탑승하세요. 도보 표식은 하늘색입니다.'],
    ['map','해무시 탐색','미니맵을 눌러 전체 지도를 보세요. 민트색 십자는 수리소, 분홍색 테이프는 수집품입니다.']
  ].map(([id,title,content])=>'<div><b>'+icon(id)+title+'</b><p class="sub">'+content+'</p></div>').join('')+'</div>'+
    '<small class="note">키보드　WASD / 방향키 이동　·　Shift 니트로　·　Space 드리프트　·　E 승하차　·　M 지도　·　Esc 정지</small>','guide')
}
export function garage(s,type,paint){
  const c=cars[type], has=s.owned.includes(type), selected=type===s.model&&paint===s.paint
  return round('back','back','돌아가기')+'<section class="side"><div class="row"><h2>차고</h2>'+cash(s.money)+'</div>'+
  '<div class="car-select">'+btn('prevCar',icon('prev'))+'<b>'+c.name+'</b>'+btn('nextCar',icon('next'))+'</div>'+
  '<div class="info">최고 '+Math.round((c.max+s.engine*1.7)*3.6)+' km/h　·　가속 '+Math.round(c.accel+s.engine*1.35)+'　·　차체 '+Math.round(100*c.armor*(1+s.armor*.24))+'</div>'+
  '<div class="swatches">'+paints.map((n,i)=>'<button aria-label="도색 '+(i+1)+'" data-act="paint'+i+'" style="--color:#'+n.toString(16).padStart(6,'0')+'" class="'+(i===paint?'selected':'')+'"></button>').join('')+'</div>'+
  btn('buy',selected?'선택한 차량':has?'이 차량으로 운행':'구매 및 선택　₩'+money(c.price),'go',selected)+
  '<div class="tune">'+cap('TUNING')+upgrades.map(([key,label])=>btn(key,'<b>'+label+'</b><span>'+[1,2,3].map(n=>'<i class="'+(n<=s[key]?'good':'')+'"></i>').join('')+'</span><span>'+(s[key]===3?'MAX':'₩'+money(tuneCost(s[key])))+'</span>','',s[key]===3)).join('')+'</div></section>'
}
export function mapPanel(g){
  return '<section class="window city-map">'+close+'<canvas width="900" height="900" id="map"></canvas><div>'+cap('HAEMU')+'<h2>해무시 지도</h2><p class="sub">'+district(g.p.x,g.p.z)+'　·　'+(g.driven/1000).toFixed(1)+' km</p>'+
    '<div class="legend">'+[['#fff','내 위치'],['#ffdb36','목적지'],['#55efc5','수리소'],['#ed70ff','숨은 테이프　'+g.save.tapes.length+' / '+tapes.length],['#ff344f','추격대']].map(([col,txt])=>'<div><i style="background:'+col+'"></i>'+txt+'</div>').join('')+'</div>'+
    '<p class="sub">'+(g.order?g.order.name+' · '+g.order.target.place:g.rush?'무한 릴레이 · '+g.step+'개 통과':g.job?g.job.title+' · '+(g.target?.name||'완료'):'지도를 터치하면 가까운 도로로 안내합니다.')+'</p>'+go('resume','계속하기')+'</div></section>'
}
export function orders(g,list){
  if(g.order){
    const o=g.order
    return win(o.name,'<div class="sub">'+o.detail+'</div>'+
      stats(['목적지',o.target.place],['남은 시간',Math.ceil(o.seconds)+'초'],['기본 보상','₩'+money(o.pay)])+
      '<div class="actions">'+btn('cancelOrder','의뢰 취소')+go('back','계속 운행')+'</div>','brief')
  }
  return win('심야 콜','<div class="requests">'+list.map((o,i)=>btn('request'+i,
    '<b>'+o.name+'</b><span>'+o.from.place+'　→　'+o.to.place+'</span><strong>'+o.limit+'초　₩'+money(o.pay)+'</strong><small>'+o.detail+'</small>')).join('')+
    '</div><p class="note">의뢰를 누르면 즉시 시작합니다.　·　누적 완료 '+g.save.deliveries+'건</p>','orderbook')
}
