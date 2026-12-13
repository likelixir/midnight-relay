// The entire district, including Korean signs, shares a single opaque atlas.
// Everything is rasterized locally. The Android build needs no web fonts or assets here.
import * as THREE from 'three';

export function randomStream(seed) {
  let a = seed >>> 0;
  return () => {
    a ^= a << 13; a ^= a >>> 17; a ^= a << 5;
    return (a >>> 0) / 4294967296;
  };
}

const T = Math.PI * 2;
const mix = (a,b,f) => a+(b-a)*f;
const smooth = f => f*f*(3-2*f);
const clamp = f => Math.min(1,Math.max(0,f));
const sans = '"Black Han Sans", "Noto Sans CJK KR", sans-serif';
function tileNoise(rng) {
  const arr = Float32Array.from({length:65536}, () => rng()-.5);
  return (x,y) => {
    let i=x|0,j=y|0, s=smooth(x-i), t=smooth(y-j);
    let a=(i&255)+((j&255)<<8), b=((i+1)&255)+((j&255)<<8);
    return mix(mix(arr[a],arr[b],s),mix(arr[(a+256)&65535],arr[(b+256)&65535],s),t);
  };
}

function atlas(size=2048) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d', {willReadFrequently:true});
  const edges=[];
  function tile(x,y,w,h,draw,pad=true) {
    c.save(); c.translate(x,y);
    c.beginPath(); c.rect(0,0,w,h); c.clip();
    draw(c,w,h,x,y); c.restore();
    if(pad) edges.push([x,y,w,h]);
    return [(x+.5)/size,(y+.5)/size,(x+w-.5)/size,(y+h-.5)/size];
  }
  function texture() {
    // Bleed the outer two texels in one pass. Self-drawing a canvas for each
    // edge forces a full atlas snapshot on some versions of Android WebView.
    if(edges.length) {
      const pixels=c.getImageData(0,0,size,size);
      const rgba=new Uint32Array(pixels.data.buffer);
      for(const [x,y,w,h] of edges){
        for(let j=y;j<y+h;j++){
          const left=j*size+x,right=left+w-1;
          rgba[left-1]=rgba[left-2]=rgba[left];
          rgba[right+1]=rgba[right+2]=rgba[right];
        }
        const lo=y*size+x-2,hi=lo+(h-1)*size;
        for(let i=1;i<=2;i++) {
          rgba.copyWithin(lo-size*i,lo,lo+w+4);
          rgba.copyWithin(hi+size*i,hi,hi+w+4);
        }
      }
      c.putImageData(pixels,0,0);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  return {tile,texture};
}
function rect(c,x,y,w,h,col) { c.fillStyle=col; c.fillRect(x,y,w,h); }
function disk(c,x,y,r,col) { c.beginPath(); c.arc(x,y,r,0,T); c.fillStyle=col; c.fill(); }
function line(c,x1,y1,x2,y2,s,col) {
  c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2); c.strokeStyle=col; c.lineWidth=s; c.stroke();
}
function text(c,value,x,y,size,color,w) {
  c.font='900 '+size+'px '+sans; c.textBaseline='middle'; c.textAlign='center'; c.fillStyle=color;
  c.fillText(value,x,y,w||1000);
}
function noiseLayer(c,w,h,x,y,n,rng,variation,base) {
  let px = c.createImageData(w,h), d=px.data;
  for(let j=0,i=0;j<h;j++) for(let k=0;k<w;k++,i+=4){
    const f = (n(k*.032,j*.04)*.7+n(k*.16,j*.19)*.36+(rng()-.5)*.8)*variation;
    d[i]=base[0]+f; d[i+1]=base[1]+f; d[i+2]=base[2]+f; d[i+3]=255;
  }
  c.putImageData(px,x,y);
}

function asphalt(c,w,h,x,y,n,rng,k) {
  let px = c.createImageData(w,h), d=px.data, junction=h===w;
  // A blue aggregate base with wheel polish, patched tar, puddles and grain.
  for(let j=0,i=0;j<h;j++) for(let u=0;u<w;u++,i+=4){
    const a=u+x, b=j+y;
    const f=n(a*.011,b*.013)+n(a*.025,b*.030)*.55+n(a*.12,b*.13)*.2;
    const rip=n(a*.05,b*.55), water=clamp((f+rip*.22-.15)*9);
    const edge=Math.min(u,w-u), ao= !junction ? Math.max(0,1-edge/34)*13 : 0;
    const bands=!junction?(n(u*.021,0)*5+n(u*.09,0)*3):0;
    const streak=((rng()-.5)*12+n(a*.25,b*.25)*7+rip*6+f*11-ao+bands);
    const s=streak+water*(8+22*rip);
    d[i]=29+s*.82; d[i+1]=39+s; d[i+2]=61+s*1.3; d[i+3]=255;
  }
  c.putImageData(px,x,y);
  c.globalAlpha=.48;
  for(let i=0;i<4;i++){
    let a=rng()*w,b=rng()*h;
    rect(c,a,b,40+rng()*120,20+rng()*120,rng()>.5?'#1a2036':'#2c3a50');
    line(c,a,b,a+40,b,2,'#0f1528');
  }
  for(let i=0;i<19;i++) {
    let a=rng()*w,b=rng()*h,th=rng()*T;
    for(let j=0;j<12;j++){
      th+=(rng()-.5)*2.1;
      let px=a+Math.cos(th)*rng()*10, py=b+Math.sin(th)*rng()*10;
      line(c,px,py,a,b,rng()*1.5+.5,'#0f1931'); a=px; b=py;
    }
  }
  c.globalAlpha=1;
  if(junction){
    c.strokeStyle='#13192550'; c.lineWidth=6;
    for(let j=0;j<2;j++){
      c.beginPath(); c.arc(-28,-30,w*.71+j*44,.04,1.59); c.stroke();
    }
    if(k===1) {
      c.globalAlpha=.63;
      c.strokeStyle='#d39c58'; c.lineWidth=3; c.strokeRect(34,34,w-68,h-68);
      for(let t=0;t<2;t++){
        line(c,34,34,w-34,h-34,3,'#d39c58');
        c.translate(w,0); c.rotate(Math.PI/2);
      }
    }
    return;
  }
  const paint = '#bbcddd', white='#a9bdce';
  for(let l=0;l<2;l++){
    c.save();
    if(l){ c.translate(w,h); c.rotate(Math.PI); }
    const m=w/2;
    rect(c,m+2,87,3.6,h-174,'#ffc563');
    // Edge drains, curb paint and parallel parking guides.
    rect(c,w-19,0,3.4,h,'#e0ae5e');
    rect(c,w-7,0,1.2,h,'#5e6f82');
    for(let j=2;j<h-16;j+=48) rect(c,w-7,j,7,2,'#080f28');
    for(let j=86;j<h-90;j+=239){
      rect(c,w-16,j,13,22,'#10192c');
      for(let a=1;a<20;a+=3) rect(c,w-15,j+a,10,1.5,'#42536b');
    }
    for(let j=-6;j<6;j++) rect(c,m+6+j*27,9,15.2,51,paint);
    rect(c,m+4,79,m-24,7,paint);
    for(let j=108;j<h-120;j+=69) rect(c,w-55,j,2.4,30,white);
    const p=m+68;
    if((k===0 && !l) || (k===1 && l)){
      c.save(); c.translate(p,250); c.scale(1,1.55); text(c,'50',0,-1,37,white); c.restore();
    } else {
      rect(c,p-4,178,8,59,white);
      c.beginPath(); c.moveTo(p,147); c.lineTo(p-20,189); c.lineTo(p,182); c.lineTo(p+20,189); c.fillStyle=white; c.fill();
      if(k===2){
        line(c,p,218,p-18,201,7,white);
        line(c,p-18,201,p-32,201,7,white);
        c.beginPath(); c.moveTo(p-49,201); c.lineTo(p-24,187);
        c.lineTo(p-28,201); c.lineTo(p-24,215); c.fill();
      }
    }
    if((k+l)%2===1){
      let cx=m+121,cy=337;
      disk(c,cx,cy,14,'#10192f'); disk(c,cx,cy,13,'#516278'); disk(c,cx,cy,11,'#202b42');
      for(let j=-2;j<3;j++) line(c,cx-6,cy+j*3,cx+6,cy+j*3,1.3,'#526075');
    }
    c.restore();
  }
  // Worn paint speckles over the markings.
  c.globalAlpha=.34; c.fillStyle='#101b35';
  for(let j=0;j<6000;j++) c.fillRect(rng()*w,rng()*h,rng()*2.8,rng()*3.5);
}

function pavement(c,w,h,x,y,n,rng,park=false) {
  noiseLayer(c,w,h,x,y,n,rng,park?19:10,park?[18,62,65]:[62,76,99]);
  if(park) {
    c.globalAlpha=.12;
    for(let j=0;j<h;j+=66) rect(c,0,j,w,32,'#456b71');
    c.globalAlpha=.8;
    for(let j=0;j<4200;j++) rect(c,rng()*w,rng()*h,2,2,rng()>.5?'#1f5653':'#103439');
    return;
  }
  let k=w/32;
  for(let i=0;i<32;i++){
    line(c,i*k,0,i*k,h,1,'#24314a'); line(c,0,i*k,w,i*k,1,'#25314a');
    for(let j=0;j<32;j++) {
      c.globalAlpha=rng()*.1; rect(c,i*k+1,j*k+1,k-2,k-2,'#a9b9b7');
      c.globalAlpha=1;
    }
  }
  for(let a=0;a<4;a++){
    rect(c,0,0,w,5,'#8897aa'); rect(c,0,5,w,1.5,'#18283e');
    for(let i=0;i<32;i++) rect(c,i*k,0,1,5,'#233451');
    rect(c,26,15,w-53,3.4,'#947f63');
    for(let i=16;i<w-16;i+=8) rect(c,i,15,1,3.4,'#493f39');
    rect(c,13,13,5,5,'#c7a270');
    c.translate(w,0); c.rotate(Math.PI/2);
  }
}

function rooftop(c,w,h,x,y,n,rng,k) {
  const color=[[46,61,86],[40,50,73],[54,53,80],[35,62,81]][k];
  noiseLayer(c,w,h,x,y,n,rng,11,color);
  for(let i=0;i<w;i+=k===3?16:80) {
    rect(c,i,0,2,h,'#111a346c'); rect(c,i+2,0,1.5,h,'#688cab50');
    if(k!==3) rect(c,0,i,w,2,'#22273d65');
  }
  for(let i=0;i<12;i++) {
    let a=rng()*w,b=rng()*h;
    rect(c,a,b,rng()*70,rng()*60,'#06152d2d');
  }
  for(let i=0;i<16;i++){
    c.strokeStyle='#0d172939'; c.lineWidth=3;
    c.strokeRect(i,i,w-i*2,h-i*2);
  }
  rect(c,0,0,w,6,'#3d4761');
  rect(c,0,h-8,w,8,'#182538');
  for(let i=0;i<4;i++){
    rect(c,0,0,w,3,'#78859a');
    c.translate(w,0); c.rotate(Math.PI/2);
  }
}

function facade(c,w,h,rng,k) {
  const colors=[['#19243f','#1a5582','#62dafb'],['#272441','#59435e','#ffbb71'],
    ['#20263d','#395680','#78a6ff'],['#312444','#693769','#fa85cf'],
    ['#163048','#216782','#62f5e0'],['#28273c','#543c58','#ff8c5b'],
    ['#273347','#34476d','#d0e2ff'],['#2b3050','#365276','#ccb8ff']][k];
  rect(c,0,0,w,h,colors[0]);
  const cols= k%3===1?5:8, rows=k%3===0?4:3;
  const cw=w/cols,ch=h/rows;
  for(let i=0;i<rows;i++) {
    rect(c,0,ch*i,w,ch-2,k%2?'#0c112a':'#11182d');
    rect(c,0,ch*i,w,5,'#4b5072');
    for(let j=0;j<cols;j++) {
      let dx=j*cw+2, dy=i*ch+9, ww=cw-5, hh=ch-17, lit=rng()<.24;
      let g=c.createLinearGradient(0,dy,0,dy+hh);
      g.addColorStop(0,lit?(rng()>.7?'#ffe8bd':colors[2]):colors[1]);
      g.addColorStop(1,lit?colors[1]:'#171b32');
      rect(c,dx,dy,ww,hh,g);
      rect(c,dx,dy,ww,3,lit?colors[2]:'#394566');
      rect(c,dx,dy+hh*.7,ww,2,'#10192c');
      if(k%2) rect(c,dx+ww*.55,dy,2,hh,'#202238');
      if(lit && rng()>.6) for(let k=4;k<hh*.5;k+=4) rect(c,dx,dy+k,ww,1.5,'#202238');
      if(rng()>.7) rect(c,dx+ww*.33,dy+hh*.6,ww*.62,hh*.4,'#11192a82');
    }
    rect(c,0,(i+1)*ch-7,w,5,colors[0]);
  }
}

function shop(c,w,h,rng,k) {
  let [base,hot,middle]=[['#112c53','#b6fff8','#077eb3'],['#321941','#ffdda3','#b64455'],
   ['#192043','#ffcaff','#bd3286'],['#211b36','#ffd97a','#cd6438'],
   ['#13192f','#cfc4ff','#6953c0'],['#022c36','#abffcd','#059698'],
   ['#1d2736','#bdbbd1','#546583'],['#250c2a','#ffd5c2','#dc3163']][k];
  rect(c,0,0,w,h,base);
  if(k===6 || k===7) {
    for(let j=12;j<h;j+=7) rect(c,6,j,w-12,4,middle);
    rect(c,5,10,w-10,8,hot);
    text(c,'R-'+(k===6?'09':'12'),w*.5,74,44,base);
    return;
  }
  const sw=(w-20)/5;
  for(let i=0;i<5;i++) {
    let a=10+i*sw,d=23,b=sw-5,e=i===3?h-24:h-45;
    let g=c.createLinearGradient(0,d,0,d+e);
    g.addColorStop(0,hot); g.addColorStop(.25,middle); g.addColorStop(1,base);
    rect(c,a,d,b,e,g);
    rect(c,a,d+20,b,3,base);
    if(i===3){ rect(c,a,d+42,3,25,hot); continue; }
    for(let row=0;row<3;row++) {
      let yy=d+55+row*20;
      for(let col=0;col<6;col++){
        let height=6+rng()*10;
        rect(c,a+col*b/6, yy-height, b/6-2,height,rng()>.6?hot:middle);
      }
      rect(c,a,yy,b,4,base);
    }
  }
  for(let i=0;i<4;i++) rect(c,8+i*60,10,52,6,hot);
}

function nightShop(c,w,h){
  const r=randomStream(464472);
  const peach='#ff9055',white='#e6fff7',mint='#5effec';
  const g=c.createLinearGradient(0,0,0,h);
  g.addColorStop(0,white); g.addColorStop(.16,'#59c5da');
  g.addColorStop(.63,'#29658e'); g.addColorStop(1,'#112e4a'); rect(c,0,0,w,h,g);
  // Shelves recede behind cool tinted glass.
  for(let j=0;j<3;j++){
    let y=31+j*14;
    rect(c,0,y,w,3,'#0c2a45');
    rect(c,0,y+1,w,1,'#e7dfab');
    for(let x=3;x<w-3;x+=6){
      const b=5+r()*6;
      const col=['#fff8c5','#ff8943','#ffe35d','#66efdb','#467fe9','#ff618f','#2dcbb6','white'][Math.floor(r()*8)];
      rect(c,x,y-b,4,b,col);
      rect(c,x,y-b*.6,4,2,'#19436c70');
      if(r()>.5)rect(c,x+1,y-b-2,2,2,'#e2f1ff');
    }
  }
  for(let j=0;j<6;j++){
    const x=4+j*104;
    rect(c,x,0,100,4,'#68ebf7');
    rect(c,x+15,5,70,2,white);
    rect(c,x+32,10,36,1,white);
    if(j!==2 && j!==3){
      rect(c,x+3,15,41,21,'#124970');
      rect(c,x+4,16,39,19,j%2?'#f14e6b':'#2486ba');
      text(c,j%2?'1+1':'2+1',x+24,27,16,white,38);
    }
    c.beginPath();c.moveTo(x+25,0); c.lineTo(x+50,0); c.lineTo(x+10,h); c.lineTo(x-13,h);
    c.fillStyle='#c4ffff2e';c.fill();
    line(c,x+57,0,x+17,h,4,'#ccffff41');
    rect(c,x-4,0,5,h,'#132846');
    rect(c,x-1,0,1,h,'#458692');
  }
  rect(c,0,h-8,w,8,'#183d60'); rect(c,0,h-7,w,2,mint);
  rect(c,0,39,w,3,'#37848c'); rect(c,0,38,w,1,white);
  rect(c,0,41,w,2,peach);
  rect(c,252,1,122,h,'#0b263d');
  rect(c,256,4,114,h-4,'#2883a4');
  rect(c,256,15,114,h-15,'#122546');
  for(let j=0;j<2;j++){
    const a=259+j*56;
    rect(c,a,17,52,h-19,'#26618d'); rect(c,a,17,52,20,'#60ccd6');
    rect(c,a,40,52,2,mint); rect(c,a,42,52,2,peach);
    rect(c,a+(j===0?46:3),38,2,14,white);
  }
  text(c,'OPEN  24H',313,10,10,white,90);
  for(let i=0;i<4;i++) rect(c,35+i*161,0,74,3,white);
}

// Neon palette, text and matching shop window colors
const signData = [
  ['라임 24',0x42ffe5,0],['레트로 게임',0xff3284,2],['한밤 국수',0xff9637,3],['RELAY',0xff3b99,2],
  ['호텔 나루',0xde6fff,4],['펄스 클럽',0xf2439a,2],['해무 상가',0x26f4eb,5],['전파사',0xffad43,3],
  ['동문시장',0xff425e,1],['코인 노래방',0xfa5cff,2],['소다 정비',0x36d9ff,0],['분식 골목',0xff673b,1],
  ['COAST',0x479aff,0],['시티 택시',0xffbc4b,3],['심야 극장',0xff4591,2],['밤바다',0x36e0cb,5],
  ['북항 금융',0x79dfff,0],['WAVE',0x47d9ef,0],['해성 무역',0x809cff,4],['루나 호텔',0xe6a3ff,4],
  ['BLUE FM',0x4fc3ff,0],['별빛 병원',0x4affbc,5],['시립 도서관',0x36dfcd,5],['MOON',0x8c9fff,4],
  ['서림약국',0x42e7a9,5],['동네 슈퍼',0xffb24e,3],['해무 세탁',0x62dbff,0],['커피 숲',0xff9064,1],
  ['남부 물류',0xff8055,6],['부두 창고',0xffbb36,7],['HARBOR',0x30cceb,6],['냉동 수산',0x6a9bff,6],
  ['아케이드',0xff3a92,2],['편의점',0x34f8ff,0],['포장마차',0xff8740,1],['노래방',0xe85dff,2],
  ['당구장',0x2deaa4,5],['호텔',0xff506a,1],['민박',0xffb145,3],['카페',0x65e7ff,0],
].map(([label,tint,window]) => ({label,tint,window,css:'#'+tint.toString(16).padStart(6,'0')}));

function neon(c,w,h,k) {
  const {label,css}=signData[k];
  let vertical=k>=32;
  if(vertical){
    c.translate(w,0); c.rotate(Math.PI/2); [w,h]=[h,w];
  }
  rect(c,0,0,w,h,'#0e1028');
  c.globalAlpha=.15; rect(c,0,0,w,h,css); c.globalAlpha=1;
  if(k===0){
    rect(c,4,4,w-8,h-8,'#defcff');
    rect(c,4,4,12,h-8,'#27e1cf');
    rect(c,20,4,7,h-8,'#fe8c32');
    text(c,'라임',90,h*.52,52,'#113b69',107);
    rect(c,154,4,w-158,h-8,'#00a994');
    text(c,'24',199,h*.52,52,'#fffac4',80); return;
  }
  c.shadowColor=css; c.shadowBlur=12; c.strokeStyle=css; c.lineWidth=4;
  if(k%3!==2 || vertical) c.strokeRect(6,6,w-12,h-12);
  else { rect(c,0,4,w,5,css); rect(c,0,h-9,w,5,css); }
  function drawLabel(color) {
    if(vertical) {
      const step=(h-18)/label.length, size=Math.min(w-18,step*.92);
      for(let i=0;i<label.length;i++) text(c,label[i],w*.5,10+step*(i+.5),size,color,w-15);
    } else {
      let len=label.replace(/ /g,'').length;
      text(c,label,w*.5,h*.52,Math.min(h*.73,240/len),color,w-31);
    }
  }
  drawLabel(css); c.shadowBlur=6;
  drawLabel(k%2?'#fff3f1':'#ebfeff');
}

function utility(c,w,h,k) {
  if(k===0){
    rect(c,0,0,w,h,'#6e8091');
    for(let x of [14,w-14]) for(let y of [14,h-14]) disk(c,x,y,6,'#1d2941');
    let r=w*.45;
    c.translate(w*.5,h*.5);
    disk(c,0,0,r,'#95aac1'); disk(c,0,0,r-4,'#182339');
    for(let i=0;i<8;i++){
      c.rotate(T/8);
      c.beginPath(); c.moveTo(2,4); c.quadraticCurveTo(0,-60,54,-74);
      c.quadraticCurveTo(100,-45,2,4); c.fillStyle='#567188'; c.fill();
    }
    for(let p=30;p<r;p+=10) {
      c.strokeStyle='#152842'; c.lineWidth=3;
      c.beginPath(); c.arc(0,0,p,0,T); c.stroke();
    }
    disk(c,0,0,22,'#708b9f'); disk(c,0,0,15,'#293a52');
  } else if(k===1){
    rect(c,0,0,w,h,'#334665');
    for(let i=11;i<h-12;i+=13) { rect(c,7,i,w-14,8,'#162340'); rect(c,7,i+8,w-14,3,'#758fab'); }
    rect(c,w/2-4,0,8,h,'#475976');
  } else if(k===2){
    rect(c,0,0,w,h,'#cbd8e5');
    for(let i=0;i<w;i+=15) { rect(c,i,0,7,h,'#a7b7ca'); rect(c,i+7,0,4,h,'#73899f'); }
    rect(c,0,0,w,9,'#d2dce6'); rect(c,0,h-10,w,10,'#b6c5d5');
    for(let i=0;i<6;i++) rect(c,w-30+i*4,h-38,2,24,'#e4e9fb');
  } else if(k===3){
    rect(c,0,0,w,h,'#1a2539'); text(c,'P',w*.5,h*.52,h*.76,'#d0e6ff');
  } else if(k===4){
    rect(c,0,0,w,h,'#253e57'); disk(c,w*.5,h*.5,w*.45,'#bbc1a7');
    disk(c,w*.5,h*.5,w*.42,'#243954'); text(c,'H',w*.5,h*.5,h*.66,'#cfce93');
  } else if(k===5){
    rect(c,0,0,w,h,'#de9836');
    for(let i=-1;i<6;i++) line(c,i*w/4,0,i*w/4-w/6,h,w/7,'#1b2335');
  } else {
    rect(c,0,0,w,h,'#ffffff');
  }
}

export function paintCity() {
  const a=atlas(), rng=randomStream(845301), n=tileNoise(rng);
  const list=(len,fn)=>Array.from({length:len},(_,i)=>fn(i));
  const road=list(3,i=>a.tile(4+i*374,4,368,874,(...r)=>asphalt(...r,n,rng,i)));
  const crossing=list(2,i=>a.tile(1126+i*374,4,368,368,(...r)=>asphalt(...r,n,rng,i)));
  const sidewalk=a.tile(1126,378,480,480,(...r)=>pavement(...r,n,rng));
  const grass=a.tile(1614,378,418,418,(...r)=>pavement(...r,n,rng,true));
  const roofs=list(4,i=>a.tile(4+i*326,884,320,320,(...r)=>rooftop(...r,n,rng,i)));
  const equipment=list(3,i=>a.tile(1308+i*240,884,230,230,(c,w,h)=>utility(c,w,h,i)));
  for(let i=0;i<3;i++) equipment.push(a.tile(1876,4+i*122,116,116,(c,w,h)=>utility(c,w,h,3+i)));
  const walls=list(8,i=>a.tile(4+i*254,1210,246,246,(c,w,h)=>facade(c,w,h,rng,i)));
  const windows=list(8,i=>a.tile(4+i*254,1466,248,143,(c,w,h)=>shop(c,w,h,rng,i)));
  const signs=list(40,i=>({...signData[i],tex:a.tile(4+(i%8)*254,1616+(i>>3)*86,248,78,(c,w,h)=>neon(c,w,h,i))}));
  const white=a.tile(1320,1124,68,68,(c,w,h)=>utility(c,w,h,6));
  const convenience=a.tile(1400,1126,630,76,nightShop);
  const parkSign=a.tile(1616,806,196,62,(c,w,h)=>{
    rect(c,0,0,w,h,'#0d4b51');
    c.strokeStyle='#8cdfc1'; c.lineWidth=3; c.strokeRect(4,4,w-8,h-8);
    text(c,'서림공원',w/2,h*.5,46,'#e6fccc',w-24);
  });
  const waves=a.tile(1820,806,204,62,(c,w,h)=>{
    rect(c,0,0,w,h,'#075274');
    const r=randomStream(422162);
    for(let i=0;i<218;i++){
      let x=r()*w,y=r()*h;
      line(c,x,y,x+1+r()*13,y+r()*1.2,1.21,i%4?'#1386a4':'#3ac0cb');
    }
  });
  const solid=a.texture();
  const b=atlas(1024);
  const spot=b.tile(0,0,256,256,(c)=>{
    const g=c.createRadialGradient(128,128,0,128,128,127);
    for(const [v,t] of [[0,1],[.08,.83],[.3,.47],[.62,.13],[1,0]])g.addColorStop(v,'rgba(255,255,255,'+t+')');
    rect(c,0,0,256,256,g);
  },false);
  const ao=b.tile(260,0,256,256,(c)=>{
    c.shadowColor='#ffffff'; c.shadowBlur=16;
    rect(c,25,25,206,206,'#ffffff');
  },false);
  const oval=b.tile(516,0,256,256,(c)=>{
    c.shadowColor='#ffffff'; c.shadowBlur=12;
    disk(c,128,128,111,'#ffffff');
  },false);
  const wet=list(2,k=>b.tile(4+512*k,260,502,752,(c,w,h,x,y)=>{
    const img=c.createImageData(w,h), d=img.data;
    for(let j=0,i=0;j<h;j++) for(let u=0;u<w;u++,i+=4){
      let v=j/h, t=(u/w-.5)*2;
      const noise=n(u*.025+x,j*.24), patch=n(u*.07+x,j*.045);
      const edge=clamp((1-Math.abs(t+noise*.18))*3);
      const taper=k?1-Math.abs(2*v-1):clamp(v*12)*Math.pow(1-v,1.5);
      const glow=clamp((noise+patch*.34+(rng()-.5)*.38+.12)*1.7);
      const shine=edge*taper*(.15+.92*glow)*(.2+.8*Math.pow(1-Math.abs(t),1.7));
      d[i]=d[i+1]=d[i+2]=255; d[i+3]=255*shine;
    }
    c.putImageData(img,x,y);
  },false));
  return {solid,alpha:b.texture(),white,convenience,road,crossing,sidewalk,grass,roofs,equipment,walls,windows,signs,spot,ao,oval,parkSign,waves,wet};
}
