export const cars = {
  comet:{name:'코멧 GT',max:31, accel:13, grip:1, armor:1, price:0},
  compact:{name:'피코 S',max:27, accel:15, grip:1.22, armor:.85, price:700},
  van:{name:'불독 밴',max:26, accel:10, grip:.83, armor:1.9, price:950},
  taxi:{name:'심야 택시',max:32, accel:12, grip:1.08, armor:1.25, price:1300},
  turbo:{name:'벡터 R',max:38, accel:16, grip:.98, armor:1, price:3200},
}
export const paints=[0xffc416,0xf53457,0x11eddb,0xf3f6ff,0x9e6aff,0x3560fe,0xff7237,0x242943]
export const upgrades=[
  ['engine','엔진','최고 속도와 가속력'],
  ['armor','차체','충돌 피해 감소'],
  ['nitro','니트로','부스트 지속 시간'],
]
export const tuneCost=n=>[400,900,1600][n]
export const tapes=[
  [6,34],[-48,-33],[118,-77],[143,61],[169,130],[-98,185],
  [-169,-132],[22,-207],[209,-187],[-137,101],[-222,25],[-70,-155]
].map(([x,z],i)=>({x,z,i}))
export const shops=[[9,0],[162,-54],[-162,54],[0,162],[-54,-162]].map(([x,z])=>({x,z}))
export const clamp=(a,min,max)=>Math.min(max,Math.max(min,a))
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const angle=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
export const money=n=>Math.floor(n).toLocaleString('en-US')
export const two=n=>String(n).padStart(2,'0')
export const district=(x,z)=>z<=-108?'북항 업무지구':z>=108?'남부 부두':x<=-108?'서림공원':x>=108?'동문 야시장':'중앙 네온가'
export const grid=a=>clamp(Math.round(a/54)*54,-216,216)
const point=(x,z,name,extra={})=>({x,z,name,...extra})
const run=(...locs)=>locs.map(([x,z],i)=>point(x,z,'게이트 '+(i+1)))
// Coordinates are on the road grid or a walkable section of curb.
export const jobs=[
  {title:'첫 번째 신호',kind:'퀵 서비스', pay:500, limit:80,
   intro:'여기는 해무 라디오. 노란 표식을 따라 데모 테이프를 방송국에 가져다줘.',
   route:[point(3.6,-21,'테이프 수령'),point(0,-54,'중앙 사거리'),point(108,-54,'동문 방송국')]},
  {title:'심야 급행',kind:'타임 어택',pay:650,limit:55,start:[-158,86,0],
   intro:'마감까지 55초. 교차로에선 속도를 줄이고 직선에서 니트로를 써 봐.',
   route:run([-162,0],[-54,0],[-54,-108],[54,-108],[54,-54],[162,-54])},
  {title:'비밀 접선',kind:'도보 수령',pay:800,limit:95,start:[-3,-22,2],
   intro:'부두 연락책이 기다리고 있어. 파란 표식 앞에 차를 세우고 내려서 원본을 받아.',
   route:[point(-9.2,76,'연락책 · 내려서 접근',{foot:true}),point(0,108,'차량에 탑승'),point(-108,108,'남부 창고'),point(-108,0,'서림 스튜디오')]},
  {title:'빨간 사이렌',kind:'추격전',pay:950,limit:80,start:[58,38,0],
   intro:'방송을 막으려는 순찰대가 붙었어. 빠르게 달려서 따돌리고 북항으로 가.',
   route:[point(54,0,'송신기 확보',{heat:2}),point(-54,0,'지하상가'),point(-54,-162,'북항 중계소',{clear:true})]},
  {title:'유리판 위의 밤',kind:'무사고 배송',pay:1100,limit:85,start:[-182,-51,1],fragile:true,
   intro:'딱 한 장 남은 음반이야. 화물 내구도가 바닥나기 전에 남부 부두로 배달해 줘.',
   route:[point(-108,-54,'음반 보관소'),point(-108,54,'서림 터널 입구'),point(108,54,'동문 대로'),point(108,162,'부두 레코드')]},
  {title:'빈차의 비밀',kind:'차량 교체',pay:1250,limit:95,start:[111,43,0], special:'taxi',
   intro:'택시에 숨겨 둔 장비가 있어. 첫 표식에서 내려서 기다리는 택시로 갈아타.',
   route:[point(114.5,-21,'택시로 환승',{need:'taxi'}),point(108,-108,'야간 승강장'),point(-108,-108,'북항 전파사',{heat:1}),point(-108,54,'공원 매표소',{clear:true})]},
  {title:'해안 순환선',kind:'타임 어택',pay:1400,limit:81,start:[-142,166,1],
   intro:'해안 순환 기록에 도전해 봐. 코너에서 드리프트하면 니트로가 더 빨리 차.',
   route:run([0,162],[162,162],[162,0],[54,0],[54,-162],[-162,-162],[-162,0],[0,0],[0,108])},
  {title:'부두의 유령',kind:'잠입 운송',pay:1600,limit:110,start:[-52,18,0], special:'van',
   intro:'밴에 안테나를 실었어. 밴으로 부두를 빠져나와 도보로 서림공원에 전달해.',
   route:[point(-47.5,-23,'밴으로 환승',{need:'van',heat:2}),point(54,-54,'중앙 우체국'),point(54,108,'부두 정문',{heat:2}),point(-108,108,'서림 남문'),point(-117.2,77,'안테나 전달 · 도보',{foot:true})]},
  {title:'주파수 탈환',kind:'고속 추격전',pay:1800,limit:98,start:[-158,142,0],
   intro:'불법 전파 차단기가 가동됐어. 세 곳을 지나면서 중계망을 다시 연결해 줘.',
   route:[point(-162,54,'중계기 A',{heat:2}),point(0,54,'야시장 입구'),point(0,-108,'중계기 B',{heat:3}),point(162,-108,'중계기 C',{heat:3}),point(162,108,'방송 차량',{clear:true})]},
  {title:'미드나잇 릴레이',kind:'최종 생방송',pay:2500,limit:145,start:[4,202,0],
   intro:'마지막 테이프를 들고 도시를 한 바퀴 돌아 줘. 오늘 자정에는 모두가 우리 노래를 들을 거야.',
   route:[point(0,108,'릴레이 출발',{heat:2}),point(-162,108,'서림공원'),point(-162,-54,'구시가지'),point(-54,-54,'전파 수신',{heat:3}),point(-54,-162,'북항 업무지구'),point(162,-162,'북항 남단'),point(162,54,'동문 야시장',{heat:3}),point(0,54,'네온가 진입',{clear:true}),point(9.2,23,'생방송 스튜디오 · 도보',{foot:true})]},
]
export function defaults(){
  return { money:0,owned:['comet'],model:'comet',paint:0,engine:0,nitro:0,armor:0,records:[],tapes:[],
    music:true,sfx:true,quality:1,steering:0,best:0,deliveries:0 }
}
