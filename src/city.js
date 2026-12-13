import * as THREE from 'three';
import { paintCity, randomStream } from './cityArt.js';

const PI=Math.PI, Q=PI*.5, WHITE=0xffffff, METAL=0x425372, DARK=0x141d36;
const cos=Math.cos,sin=Math.sin;
const colors=new Map();
function color(rgb){
  if(!colors.has(rgb)) {
    const c=new THREE.Color(rgb);
    colors.set(rgb,[c.r*65535,c.g*65535,c.b*65535]);
  }
  return colors.get(rgb);
}

// Indexed meshes use normalized 16-bit attributes so deep blue gradients remain smooth.
// Local coordinates have +Z south. Angle zero is a sign facing south, upright in view.
class Batch {
  constructor(white) {
    this.white=white;
    this.p=[]; this.indices=[]; this.uv=[]; this.c=[];
  }
  face(a,b,c,d,hex,rect,shade=1,alpha=1) {
    const i=this.p.length/3;
    const [r,g,v]=color(hex), [u0,v0,u1,v1]=rect||this.white;
    const rr=r*shade, gg=g*shade, bb=v*shade, aa=alpha*65535;
    this.p.push(...a,...b,...c);
    this.c.push(rr,gg,bb,aa,rr,gg,bb,aa,rr,gg,bb,aa);
    this.uv.push(65535*u0,65535*v0,65535*u1,65535*v0,65535*u1,65535*v1);
    this.indices.push(i,i+2,i+1);
    if(d){
      this.p.push(...d); this.c.push(rr,gg,bb,aa);
      this.uv.push(65535*u0,65535*v1); this.indices.push(i,i+3,i+2);
    }
  }
  // Flat rectangle raised at the far edge by rise, for raked signage and awnings.
  top(x,y,z,w,d,col,rect,a=0,alpha=1,rise=0) {
    const c=cos(a),s=sin(a),u=w*c*.5,v=w*s*.5,p=-d*s*.5,q=d*c*.5;
    this.face([x-u-p,y+rise,z-v-q],[x+u-p,y+rise,z+v-q],[x+u+p,y,z+v+q],[x-u+p,y,z-v+q],col,rect,1,alpha);
  }
  wall(x,y,z,w,h,col,rect,a=0,shade=1,alpha=1){
    const u=w*cos(a)*.5,v=w*sin(a)*.5;
    this.face([x-u,y+h,z-v],[x+u,y+h,z+v],[x+u,y,z+v],[x-u,y,z-v],col,rect,shade,alpha);
  }
  box(x,y,z,w,h,d,col,roof=null,sides=null,topColor=col,a=0){
    const u=w*cos(a)*.5,v=w*sin(a)*.5,p=-d*sin(a)*.5,q=d*cos(a)*.5;
    if(topColor!==false) this.top(x,y+h,z,w,d,topColor,roof,a);
    this.wall(x+p,y,z+q,w,h,col,sides,a,.79);
    this.wall(x-p,y,z-q,w,h,col,sides,a+PI,.42);
    this.wall(x-u,y,z-v,d,h,col,sides,a+Q,.78);
    this.wall(x+u,y,z+v,d,h,col,sides,a-Q,.58);
  }
  rod(x,y,z,xx,yy,zz,w,col){
    let dx=xx-x,dy=yy-y,dz=zz-z, r=Math.hypot(dx,dz);
    const tx=r?dz/r*w:w,tz=r?-dx/r*w:0;
    const s=w/Math.hypot(dx,dy,dz);
    const ux=dy*dx/(r||1)*s,uy=-r*s,uz=r?dy*dz/r*s:w;
    for(const [a,b,c,light] of [[tx,0,tz,1],[ux,uy,uz,.73]]) {
      this.face([xx-a,yy-b,zz-c],[xx+a,yy+b,zz+c],[x+a,y+b,z+c],[x-a,y-b,z-c],col,null,light);
    }
  }
  mesh(mat,name){
    if(!this.p.length) return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('uv',new THREE.Uint16BufferAttribute(this.uv,2,true));
    g.setAttribute('color',new THREE.Uint16BufferAttribute(this.c,4,true));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    const m=new THREE.Mesh(g,mat); m.name=name;
    return m;
  }
}

const district=(x,z)=>z<=-108?1:z>=108?4:x<=-108?2:x>=108?3:0;

export function createCity(scene){
  const art=paintCity();
  const stone=new THREE.MeshBasicMaterial({map:art.solid,vertexColors:true,side:THREE.DoubleSide});
  const dark=new THREE.MeshBasicMaterial({map:art.alpha,vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false});
  const light=new THREE.MeshBasicMaterial({map:art.alpha,vertexColors:true,side:THREE.DoubleSide,transparent:true,
    depthWrite:false,blending:THREE.AdditiveBlending,fog:true});
  // Fade the additive pass to zero instead of accumulating a second layer of fog.
  light.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
      #endif
    `);
  };
  dark.forceSinglePass=light.forceSinglePass=true;
  const buildings=[], chunks=[];
  let geo,shade,glow,rnd,zone,signals;
  const choose=a=>a[Math.floor(rnd()*a.length)];
  const pick=(a,b)=>a+(b-a)*rnd();
  const integer=(a,b)=>Math.floor(pick(a,b+1));
  function obstacle(x,z,w,d,h,prop=false){ buildings.push({x,z,w,d,h,prop}); }
  function contact(x,y,z,w,d,alpha=.84,a=0) {
    shade.top(x,y,z,w*1.24,d*1.24,0x060c22,art.ao,a,alpha);
  }
  function spill(x,y,z,w,d,color,alpha) {
    glow.top(x,y,z,w,d,color,art.spot,0,alpha);
  }
  function glint(x,y,z,color,r=1.3,power=.65) {
    glow.top(x,y-.18*r,z,r,r*.9,color,art.spot,0,power,.36*r);
  }
  function reflection(x,z,w,d,color,alpha=.5,k=0,a=0) {
    glow.top(x,.09,z,w,d,color,art.wet[k],a,alpha);
  }
  function lamp(x,z,a,k=0) {
    const dx=-sin(a),dz=cos(a), fx=x+dx*2.5,fz=z+dz*2.5;
    const color=k===1?0x76deff:k===2?0xf4a7ff:0xffbc76;
    const h=5.15;
    shade.top(x,.084,z,.87,.87,0x08122d,art.oval,0,.78);
    geo.box(x,.07,z,.28,.72,.28,0x344563);
    geo.rod(x,.7,z,x,h-.7,z,.075,0x657a98);
    geo.rod(x,h-.7,z,x+dx*.68,h,z+dz*.68,.075,0x8590a9);
    geo.rod(x+dx*.68,h,z+dz*.68,fx,h,fz,.066,0x8795ad);
    geo.box(fx,h-.16,fz,.5,.18,1.12,0x64718e,null,null,0xd3cdd0,a);
    geo.top(fx,h+.025,fz,.28,.85,0xfff4dc,null,a);
    glint(fx,h+.07,fz,color,3.8,.8);
    spill(fx,.088,fz,14,13,color,.33);
    reflection(fx,fz+3,4.5,10,color,.42);
  }
  function signal(x,z,a,northSouth){
    const dx=cos(a),dz=sin(a), fx=x+dx*1.3, fz=z+dz*1.3;
    const h=3.8;
    geo.box(x,.08,z,.22,.62,.22,0x36435d);
    geo.rod(x,.08,z,x,h,z,.08,METAL);
    geo.rod(x,h,z,fx,h,fz,.07,0x6c7793);
    geo.box(fx,h-.36,fz,1.58,.56,.42,0x17203b,null,null,0x596789,a);
    const phase=(Math.round(x/54)*2.1 + Math.round(z/54)*3.8 + (northSouth?0:6) + 60)%12;
    const first=glow.p.length/3;
    signals.push({first,phase,state:-1});
    for(let j=-1;j<=1;j++) {
      const xx=fx+j*.47*dx, zz=fz+j*.47*dz;
      const col=[0xff334c,0xffbb22,0x23ffbe][j+1];
      geo.box(xx,h-.29,zz,.32,.32,.57,0x0e1429,null,null,0x222538,a);
      glow.top(xx,h+.038,zz,.32,.57,col,[.125,.125,.125,.125],a);
      glint(xx,h+.04,zz,col,1.9,.85);
      reflection(fx,fz+1.7,2,6,col,.45);
    }
    if(rnd()>.38){
      geo.box(x,2.3,z,.52,.48,.52,0x333b5b);
      geo.top(x,2.79,z,.38,.38,0xdbb966);
    }
  }
  function roadway(x,z,a) {
    const dx=cos(a),dz=sin(a),fx=-dz,fz=dx;
    geo.top(x,0,z,16,38,0xffffff,choose(art.road),a);
    // Long dashed curb-side LED strips and tiny lane reflectors.
    for(let j=-3;j<=3;j++){
      const xx=x+fx*j*4.3, zz=z+fz*j*4.3;
      geo.top(xx,.012,zz,.1,.19,0xf2bf6a,null,a);
    }
    const k=district(x,z);
    if(!k || k===3 || rnd()>.2) {
      const distance=pick(5,10);
      lamp(x-8.65*dx+fx*distance,z-8.65*dz+fz*distance,a-Q,k===1?1:0);
      lamp(x+8.65*dx-fx*distance,z+8.65*dz-fz*distance,a+Q,k===3?2:rnd()>.48?1:0);
    }
  }
  function junction(x,z){
    geo.top(x,0,z,16,16,WHITE,art.crossing[(Math.abs(x)+Math.abs(z))%270===216?1:0]);
    const edge=Math.abs(x)>200 || Math.abs(z)>200;
    if(!edge) {
      signal(x-8.64,z+8.7,0,true);
      signal(x+8.64,z-8.7,PI,true);
      signal(x+8.64,z+8.7,-Q,false);
      signal(x-8.64,z-8.7,Q,false);
    }
    // The center of a junction catches indirect light from shop fronts.
    if(!edge && district(x,z)===0) {
      spill(x,.018,z,28,28,0x5595fb,.12);
      reflection(x-4,z,5,18,0x7898ed,.28,1);
    }
  }

  function signBoard(x,h,z,width,sign,a=0,rake=.9){
    const n=-sin(a),m=cos(a),s=sin(a),c=cos(a);
    const depth=width*.315,hgt=depth*rake;
    const dx=n*depth*.5,dz=m*depth*.5;
    for(let j of [-1,1]) {
      const xx=x+width*.32*j*c,zz=z+width*.32*j*s;
      geo.rod(xx,h-1,zz,xx-dx,h+hgt,zz-dz,.07,METAL);
      geo.rod(xx,h-.1,zz,xx+dx,h,zz+dz,.08,DARK);
    }
    geo.top(x,h-.04,z,width+.35,depth+.3,0x0f1325,null,a,1,hgt+.03);
    geo.top(x,h+.07,z,width,depth,WHITE,sign.tex,a,1,hgt);
    glow.top(x-.05*n,h+.12,z-.05*m,width*1.65,depth*2,sign.tint,art.spot,a,.36,hgt*1.5);
  }
  function blade(x,h,z,id){
    const data=art.signs[id], w=5.3;
    geo.box(x,h-.36,z,1.85,.36,w+.24,0x142140);
    geo.top(x,h+.025,z,w,w*.315,WHITE,data.tex,-Q);
    glow.top(x,h+.08,z,4.6,9,data.tint,art.spot,0,.35);
    spill(x,.09,z,11,16,data.tint,.38);
    reflection(x,z+2,6,11,data.tint,.65);
  }
  function ac(x,y,z,scale=1){
    const w=scale*1.68,d=scale*1.68,h=scale*.94;
    contact(x+.16,y+.024,z-.12,w*1.38,d*1.23,.72);
    geo.box(x,y,z,w,h,d,0x606e86,art.equipment[0],art.equipment[1],0xb0bfdb);
  }
  function antenna(x,h,z,s=1){
    contact(x,h+.016,z,2*s,2*s);
    geo.box(x,h,z,1.45*s,.4,1.45*s,0x5a6380);
    for(let i=0;i<4;i++){
      let dx=cos(i*Q)*.88*s,dz=sin(i*Q)*.88*s;
      geo.rod(x+dx,h+.32,z+dz,x,h+4.5*s,z,.06*s,0x847e89);
      for(let j=1;j<4;j++){
        const a=1-j*.2,b=a-.2;
        geo.rod(x+dx*a,h+4.5*s*(1-a),z+dz*a,x-dz*b,h+4.5*s*(1-b),z+dx*b,.045*s,0x7c536e);
      }
    }
    geo.rod(x,h,z,x,h+5.48*s,z,.075*s,0xeac3aa);
    for(let j=0;j<3;j++) geo.rod(x-.83*s,h+(3.4+j*.37)*s,z,x+.83*s,h+(3.4+j*.37)*s,z,.05*s,0xb0b6bf);
    geo.box(x,h+5.45*s,z,.21,.29,.21,0xff5677);
    glint(x,h+5.63*s,z,0xff2357,3.4,.88);
  }

  function roofDetails(x,y,z,w,d,special){
    const west=x-w/2,east=x+w/2,north=z-d/2,south=z+d/2;
    // Parapet coping and inward cast shadow.
    geo.wall(x,y+.01,north+.18,w-.32,.24,0x1b243c);
    geo.top(x,y+.254,north+.06,w,.24,0x69748e);
    geo.top(x,y+.254,south-.06,w,.24,0x4f5d77);
    geo.wall(x,y+.01,south+.065,w,.24,0x192840);
    for(let u of [east,west]) {
      geo.box(u,y,z,.2,.25,d,0x253955,null,null,0x626e89);
    }
    if(special==='radio'){
      antenna(east-3.1,y,north+3.1,1.28);
      signBoard(west+4.9,y+.45,south-2.3,8.1,art.signs[20],0,.95);
      ac(west+2.6,y,north+2.75,1.1);
      geo.top(west+4.4,y+.02,north+2.7,4,.38,METAL);
      return;
    }
    if(w>=15 && d>=15 && zone===1 && rnd()>.55){
      geo.top(x,y+.044,z,10,10,WHITE,art.equipment[4]);
      for(let j=0;j<4;j++) {
        let px=x+cos(j*Q+PI*.25)*7,pz=z+sin(j*Q+PI*.25)*7;
        geo.box(px,y,pz,.23,.2,.23,0xff4069); glint(px,y+.3,pz,0xff3053,1.5);
      }
      return;
    }
    if(zone===4) {
      for(let i=-1;i<=1;i++){
        contact(x+w*.25*i,y+.022,z,w*.11,d*.69);
        geo.box(x+w*.25*i,y,z,w*.1,.42,d*.65,0x3c4c66,art.equipment[1],null,0x7f9cd0);
      }
      return;
    }
    const ax=west+2.25,az=north+2.42;
    ac(ax,y,az,.95);
    if(w>10) ac(ax+2.1,y,az,.9);
    geo.top(ax,y+.022,z,.38,d-4.4,0x526782);
    geo.top(ax+.42,y+.023,z,.23,d-4.4,0x394963);
    const r=rnd();
    if(r<.25 && w>9) antenna(east-2.2,y,north+2.4,.8);
    else if(r<.72 && w>9) {
      const u=east-2.65,v=north+3.1;
      contact(u+.24,y+.019,v-.3,4.32,5.1,.74);
      geo.box(u,y,v,3.5,1.52,4.3,0x414d69,art.roofs[0],null,0xabbacb);
      geo.wall(u,y,v+2.16,1.04,1.43,0x3d4e71,art.equipment[1]);
      geo.top(u,y+1.54,v,1.55,2.6,0x7999c9,art.equipment[1]);
    }
    if(rnd()<.58 && d>11) {
      const u=x+.71,v=south-3.2;
      contact(u+.3,y+.018,v-.2,4.4,2.4,.8);
      geo.box(u,y,v,4.2,.4,2.1,0x1a2d4c,art.walls[4],null,0xd6f7ff);
      spill(u,y+.46,v,8,5,0x40cad6,.24);
    }
  }
  // The corner that opens the title shot includes a radio booth and a record store.
  function stationFront(x,z,d,shop) {
    const cyan=0x3df4f6, pink=0xff249b;
    const rgb=shop?cyan:pink;
    const width=d-.29;
    const front=x-.03;
    if(shop) {
      geo.wall(front-.06,.09,z,width,2.65,WHITE,art.convenience,Q);
      for(let j of [-1,1]) {
        const v=z+j*1.35;
        geo.box(front-.09,.09,v,.19,2.68,.14,0x0d2844,null,null,0x44778a);
        geo.box(front-.19,.14,v,.035,2.51,.052,cyan);
      }
      // Narrow drinks cabinet beside the automatic door.
      const v=z+5.7;
      contact(x-.36,.082,v,1.21,1.59);
      geo.box(x-.38,.09,v,.65,1.92,1.21,0xc03951);
      geo.wall(x-.71,.87,v,1.04,1.02,WHITE,art.windows[0],Q);
      geo.wall(x-.72,.25,v,.68,.21,0x301729,null,Q);
      geo.wall(x-.72,.65,v+.31,.2,.17,0xffefd4,null,Q);
      geo.wall(x-.72,.65,v-.08,.4,.15,0x451f48,null,Q);
      glow.wall(x-.74,.12,v,2.1,2.4,0x97e2ff,art.spot,Q,1,.41);
      spill(front-.91,.088,v,4,4,0xff387d,.39);
      geo.wall(front-1.06,2.43,z,width,.11,0xf7ffef,null,Q);
      geo.wall(front-1.06,2.29,z,width,.1,0xffb559,null,Q);
      for(let j of [-1,1]) {
        geo.wall(x-.61,3.3,z+5.8*j,.16,1.1,cyan,null,Q);
        geo.wall(x-.61,3.3,z+6.09*j,.16,1.1,0xff903f,null,Q);
      }
    } else {
      geo.wall(front-.16,2.54,z,width,.13,rgb,null,Q);
      geo.wall(front-.16,2.32,z,width,.07,0xffcfdb,null,Q);
      for(let j=-5;j<=5;j++) {
        const v=z+j*.92;
        const h=.31+.86*Math.pow(cos(j*.79-.52),2);
        geo.wall(x-.1,.39,v,.53,h,0xeb538c,null,Q);
        geo.wall(x-.1,.39+h+.13,v,.53,.09,0xffc897,null,Q);
      }
      geo.wall(x-.12,.25,z,width,.08,pink,null,Q);
      for(let j of [-1,1]) {
        const v=z+(d/2-.22)*j;
        geo.box(x-.23,.16,v,.19,5.55,.19,0xff45a9);
        glow.wall(x-.36,.16,v,2.6,6.2,pink,art.spot,Q,1,.33);
      }
      reflection(x-6.5,z,10,15,0xff42ad,.54,1,Q);
    }
    geo.wall(front-.12,.15,z,width,.075,rgb,null,Q);
    glow.wall(x-.63,1.86,z,width*1.32,3.9,rgb,art.spot,Q,1,.52);
    glow.wall(x-1.15,1.57,z,width*1.33,1.6,rgb,art.spot,Q,1,.36);
    for(let j of [-1,1]){
      glow.wall(x-.68,2.18,z+3.72*j,6.14,3.42,rgb,art.spot,Q,1,.3);
      spill(x-1.7,.085,z+j*4,7.2,6.6,rgb,.28);
    }
  }

  function frontage(x,z,w,a,height,index,big=false,vertical=false) {
    const data=art.signs[index], c=cos(a),s=sin(a), nx=-s,nz=c;
    const tint=data.tint, width=Math.min(w-.73,big?10:8);
    const shopH=Math.min(2.92,height-.65);
    geo.wall(x+nx*.06,.08,z+nz*.06,w-.25,shopH,0xffffff,art.windows[data.window],a,.93);
    for(let t of [-1,1]) {
      geo.box(x+t*c*(w/2-.18),.08,z+t*s*(w/2-.18),.34,shopH,.32,0x455377,null,null,0x53647b,a);
    }
    const awning=zone!==4 && (big || rnd()>.49);
    if(awning){
      const shadeColor=zone===2?0xda9787:tint;
      geo.top(x+nx*.59,shopH-.29,z+nz*.59,w-.3,.99,shadeColor,null,a,1,.5);
      geo.wall(x+nx*1.08,shopH-.55,z+nz*1.08,w-.3,.26,shadeColor,null,a,.58);
      if(!big && zone!==1) {
        const count=Math.floor(w/1.1), spacing=(w-.3)/count;
        for(let j=0;j<count;j++){
          const dt=(j+.25)*spacing-(w-.3)*.5;
          geo.top(x+c*dt+nx*.59,shopH-.27,z+s*dt+nz*.59,spacing*.5,.99,0xffdfbe,null,a,1,.5);
        }
      }
    }
    if(big || !vertical || height>5) {
      const sy=shopH+.03;
      geo.box(x+nx*.27,sy,z+nz*.27,width+.22,1.52,.52,0x1b263f,null,null,0x383150,a);
      geo.wall(x+nx*.54,sy+.09,z+nz*.54,width,1.33,WHITE,data.tex,a);
      glint(x+nx*.6,sy+.74,z+nz*.6,tint,width,.2);
    }
    const px=x+nx*2.5,pz=z+nz*2.5;
    spill(px,.093,pz,14,13,tint,.43);
    if(Math.abs(nx)<.5) {
      reflection(x,z+nz*5,width+1,15,tint,.65);
    } else {
      reflection(x+nx*4,z+1.4,8.7,w+4,tint,.56,1);
      reflection(x+nx*6,z-2.4,10,6,tint,.24,0,a);
    }
    if(vertical){
      const id=typeof vertical==='number'?vertical:choose([32,33,34,35,36,37,38,39]);
      const y=height*.8+.27;
      geo.rod(x,y-.21,z,x+nx*1.4,y-.21,z+nz*1.4,.1,DARK);
      blade(x+nx*1.2,y,z+nz*1.2,id);
    }
  }
  function building(x,z,w,d,h,xSide,zSide,id=null,special=''){
    obstacle(x,z,w,d,h);
    const sign=id===null?integer(...[[0,15],[16,23],[24,27],[8,15],[28,31]][zone]):id;
    const accent=art.signs[sign].tint;
    const wall=zone===1?choose([0,2,4,6]):zone===3?choose([1,3,5,7]):integer(0,7);
    let roof=zone===4?3:integer(0,3);
    contact(x+.5,.083,z-.35,w+2,d+2,.84);
    geo.box(x,.08,z,w,2.85,d,0x1b2942,null,art.windows[zone===4?6:art.signs[sign].window],false);
    geo.box(x,2.93,z,w+.26,.28,d+.26,0x33405a,null,null,0x667895);
    if(zone===4) {
      geo.box(x,3.21,z,w,h-3.21,d,0x7a8094,null,art.equipment[2],false);
      geo.box(x,h-.68,z,w+.08,.37,d+.08,accent,null,null,accent);
    }else{
      geo.box(x,3.21,z,w,h-3.21,d,WHITE,null,art.walls[wall],false);
    }
    const extra=special==='radio' || special==='arcade';
    const useNeon=extra || ((!zone || zone===3) && rnd()>.31) || (zone===1 && rnd()>.45);
    geo.box(x,h-.39,z,w+.18,.23,d+.18,0x182137);
    if(useNeon) {
      geo.box(x,h-.22,z,w+.43,.16,d+.43,accent,null,null,accent);
      if(xSide) {
        const u=x+xSide*w*.5;
        glow.top(u,h-.1,z,3,d*1.2,accent,art.spot,0,.47);
      }
      if(zSide) {
        const v=z+zSide*d*.5;
        glow.top(x,h-.1,v,w*1.35,3,accent,art.spot,0,.41);
      }
    }
    geo.box(x,h-.06,z,w+.24,.1,d+.24,0x4e5d7c,art.roofs[roof],null,WHITE);
    if(xSide) {
      const u=x+w*.5*xSide;
      const tab=special==='radio'?33:special==='arcade'?32:
        (zone===3 || (!zone && rnd()>.56))?true:false;
      frontage(u,z,d,-Q*xSide,h,sign,extra,tab);
    }
    if(special==='radio' || special==='relay') stationFront(x-w/2,z,d,special==='radio');
    if(zSide) frontage(x,z+d*.5*zSide,w,zSide>0?0:PI,h,sign,extra,false);
    roofDetails(x,h+.04,z,w,d,special);
    if(zone===1&&zSide===-1)office(x,z,w,d,h,xSide);
    if(special==='arcade') {
      signBoard(x,h+.61,z+d*.5-2.1,w*.71,art.signs[1],0,.73);
      spill(x,h+.09,z+d*.5-2.9,14,9,accent,.29);
    } else if(special==='studio') {
      signBoard(x,h+.43,z+d*.5-2.6,Math.min(11,w-.8),art.signs[20],0,1.12);
      antenna(x+1,h,z,1.35);
    } else if(!special && (zSide===1 || rnd()>.77) && rnd()<(zone===3?.79:zone===4?.27:.46)) {
      signBoard(x,h+.55,z+d*.5-1.1,Math.min(9,w-1),art.signs[sign],0,.83);
    }
  }

  // Low-poly tree crowns have two overlapping irregular rings and a skewed tip.
  function tree(x,z,scale=1,cherry=false,solid=true) {
    const col=cherry?choose([0xc84e8f,0xef78ac,0xd680ba]):choose([0x228b83,0x39947f,0x137c77,0x337e87]);
    const w=1.7*scale, y=2.25*scale;
    if(solid) obstacle(x,z,.9*scale,.9*scale,y,true);
    shade.top(x+.56*scale,.088,z-.66*scale,4.25*scale,4.3*scale,0x060f21,art.oval,0,.59);
    geo.rod(x,.08,z,x-.13,y+.1,z,.17*scale,0x5b4459);
    let ring=[], low=[];
    const start=rnd()*PI;
    for(let i=0;i<7;i++){
      let a=start+i*(PI*2/7), r=pick(.86,1.14)*w;
      ring.push([x+cos(a)*r,y+pick(-.17,.27)*scale,z+sin(a)*r]);
      low.push([x+.29+cos(a+.1)*r*.69,y+pick(.6,1.19)*scale,z+sin(a+.1)*r*.69]);
    }
    const apex=[x+.11*scale,y+1.8*scale,z-.15*scale];
    for(let i=0;i<7;i++){
      let j=(i+1)%7;
      const face=cos(start+(i+.5)*(2*PI/7)-2.12);
      geo.face(low[j],low[i],ring[i],ring[j],col,null,.43+face*.22);
      geo.face(low[i],low[j],apex,null,col,null,.71+face*.18+rnd()*.1);
    }
  }
  function promenade(x,z,a,tint,tex) {
    const c=cos(a),s=sin(a);
    for(const side of [-1,1]){
      const u=x+c*side*3.12,v=z+s*side*3.12;
      geo.box(u,.08,v,.28,3.2,.28,0x354054);
      geo.box(u,.19,v,.34,.54,.34,0x907175);
      geo.box(u,2.47,v,.72,.5,.72,0xffda79);
      glint(u,2.8,v,0xff9628,2.8);
      spill(u,.088,v,5,6,0xffab59,.4);
    }
    geo.box(x,3.25,z,7.65,.27,1.76,0x16364b,null,null,0x205562,a);
    geo.top(x,3.56,z,7.21,1.77,WHITE,tex,a,1,.75);
    geo.rod(x-3.68*c+.94*s,4.27,z-3.68*s-.94*c,x+3.68*c+.94*s,4.27,z+3.68*s-.94*c,.09,tint);
    glow.top(x,3.8,z,10,3.9,tint,art.spot,a,.34,.65);
  }

  function market(x,z,a){
    const c=cos(a),s=sin(a),X=u=>x+c*u,Z=u=>z+s*u;
    // Strings of warm lanterns hang in two shallow arcs over the food stalls.
    for(let u of [-15,0,15]) {
      geo.rod(X(u),.08,Z(u),X(u),4.16,Z(u),.065,0x665767);
      geo.box(X(u),4.11,Z(u),.23,.21,.23,0xffc37b);
    }
    for(let b of [-15,0]) {
      const arc=n=>4.1-3.2*n*(1-n);
      for(let i=0;i<6;i++){
        let u=b+i*2.5,v=u+2.5,k=u+1.25,y=arc((i+.5)/6);
        geo.rod(X(u),arc(i/6),Z(u),X(v),arc((i+1)/6),Z(v),.035,0x131c32);
        const col=i%2===0?0xff4d38:0xffac57;
        geo.box(X(k),y-.64,Z(k),.54,.55,.54,col,null,null,0xffcea2,a+PI*.25);
        geo.box(X(k),y-.1,Z(k),.31,.12,.31,0x632345);
        glint(X(k),y-.09,Z(k),col,2.65,.64);
        spill(X(k),.092,Z(k),4.7,4.6,col,.34);
      }
    }
  }

  function office(x,z,w,d,h,side) {
    const inset=x+side*(w*.5+.03);
    for(const k of [-1,1]) {
      const v=z+k*(d*.5-.36);
      geo.box(inset,3.2,v,.32,h-3.2,.52,0x496082);
      geo.box(inset+side*.18,3.23,v,.09,h-3.23,.12,0x7ed4ff);
      glint(inset,h+.25,v,0x27c6ff,2.65,.58);
    }
    if(h<9.1)return;
    const v=z+d*.5-1.26;
    for(let j=0;j<3;j++) geo.top(x,h+.44,v-j*.41,w-2,.17,0x7ae5fc);
    glow.top(x,h+.5,v-.33,w*1.24,3.1,0x47caff,art.spot,0,.55);
  }

  function bench(x,z,a=0) {
    contact(x,.086,z,2.35,1.1,.71,a);
    geo.box(x,.29,z,2.18,.25,.73,0xc88169,null,null,0xe0a589,a);
    geo.box(x+.3*sin(a),.38,z-.3*cos(a),2.18,.68,.12,0x814d47,null,null,0xebae7c,a);
  }
  function park(x,z) {
    const green=0x348279;
    geo.top(x,.049,z,31.6,31.6,0xffffff,art.grass);
    // Broad paths converge on an illuminated tiled fountain.
    for(const a of [0,Q]) {
      const c=cos(a),s=sin(a);
      geo.top(x,.055,z,32,5.1,0x3e566c,null,a);
      for(let j=0;j<20;j++){
        const u=j*1.6-15.2;
        if(Math.abs(u)>6.4)geo.top(x+c*u,.061,z+s*u,1.54,4.85,j%2?0x586a7d:0x506174,null,a);
      }
      for(let t of [-1,1]) geo.top(x-s*t*2.5,.065,z+c*t*2.5,32,.11,0xa28681,null,a);
    }
    if(zone===2)promenade(x,z+14.8,0,0x40d6ab,art.parkSign);
    geo.top(x,.071,z,13,13,0x657a88,null,PI*.25);
    geo.top(x,.077,z,11,11,0x344760,null,PI*.25);
    geo.box(x,.083,z,8.8,.58,8.8,0x788698,null,null,0xacb9bd,PI*.25);
    geo.top(x,.68,z,8,8,WHITE,art.waves,PI*.25);
    geo.box(x,.682,z,3.4,.25,3.4,0x34879b,null,null,0x77e6fc,PI*.25);
    obstacle(x,z,9.8,9.8,1.5,true);
    for(let i=0;i<10;i++) {
      const dx=cos(i*.2*PI),dz=sin(i*.2*PI);
      geo.rod(x,.91,z,x+dx*1.18,2.05,z+dz*1.18,.046,0x6cf9ff);
      geo.rod(x+dx*1.18,2.05,z+dz*1.18,x+dx*2.3,.73,z+dz*2.3,.036,0x84ddee);
      geo.top(x+dx*2.3,.703,z+dz*2.3,.43,.36,0x57dbdf);
    }
    spill(x,.95,z,10,10,0x42efff,.57);
    for(let a=0;a<4;a++){
      const k=cos(a*Q),l=sin(a*Q);
      const px=x-3.4*l+10*k,pz=z+3.4*k+10*l;
      bench(px,pz,a*Q+PI);
      geo.box(px-2.3*k,.09,pz-2.3*l,.22,2.5,.22,METAL);
      geo.box(px-2.3*k,2.56,pz-2.3*l,.51,.7,.51,0xffba6b,null,null,0xffe6c5);
      glint(px-2.3*k,3.2,pz-2.3*l,0xff9036,3);
      spill(px-2.3*k,.093,pz-2.3*l,8,7,0xffb358,.43);
      const pink=rnd()>.3;
      for(const [i,j,s] of [[13,13,1.4],[6,12,1.12],[11,7,1],[14,3,.8],[3.6,14,.9]]){
        tree(x+i*k-j*l,z+i*l+j*k,s,pink && s>1);
      }
      for(let i=0;i<22;i++){
        let dx=pick(4,14),dz=pick(4,14);
        geo.top(x+dx*k-dz*l,.087,z+dx*l+dz*k,.14,.21,choose([green,0x7eae82,0xd098b8]));
      }
    }
  }
  function freight(x,z,w=5.9,d=2.46,h=2.32,a=0,col=0xc75148){
    contact(x+.3,.084,z-.1,w+.4,d+.58,.72,a);
    geo.box(x,.084,z,w,h,d,col,art.equipment[2],art.equipment[2],col,a);
    for(let s of [-1,1]){
      geo.box(x+s*cos(a)*(w*.5-.11),h,z+s*sin(a)*(w*.5-.11),.12,.16,d,0x7a8ca2,null,null,0x8199ac,a);
    }
    obstacle(x,z,a?d:w,a?w:d,h,true);
  }
  function depot(x,z) {
    const colors=[0xb04451,0xc97e3b,0x3474b0,0x39a5a5,0x664e98];
    building(x,z-9,31,13,6.4,1,-1,integer(28,31));
    for(let i=-1;i<2;i++) {
      geo.top(x+9*i,.08,z-1.8,8,.65,WHITE,art.equipment[5]);
    }
    for(let j of [-15.7,-6.7,3.8,14.7]) {
      geo.top(x+j,.083,z+7.9,.16,14,0xe0ad5e);
      geo.top(x+j+.55,.084,z+14.9,1.25,.16,0xe0ad5e);
      geo.top(x+j,.086,z+1.14,.7,2.35,WHITE,art.equipment[5],Q);
    }
    for(let j of [-11,-3,10]) {
      let a=j===-3?Q:0;
      for(let i=0;i<2;i++){
        let u=x+j+(a?3.2*i:0),v=z+(a?8:6+i*3.3);
        freight(u,v,5.9,2.46,rnd()>.5?4.46:2.35,a,choose(colors));
      }
    }
  }
  function court(x,z){
    geo.top(x,.05,z,30.6,29.8,0xa7754f);
    geo.top(x,.059,z,29.5,28.7,0x859ac2,art.crossing[0]);
    for(let i=-6;i<7;i+=3){
      geo.top(x,.07,z+i,.18,1,0x9caed0);
    }
    for(let a of [-1,1]) {
      geo.top(x+7.5*a,.066,z,14,27,0xe2e5fa,art.crossing[0]);
      for(let k=-1;k<2;k++) {
        const xx=x+7.6*a,zz=z+k*8;
        geo.top(xx,.074,zz,11,.18,0x91a5b5);
        for(let j=0;j<4;j++) geo.top(xx-5.5+j*3.6,.075,zz+3.55,.16,6.98,0x91a5b5);
        for(let j=0;j<3;j++) {
          const slot=xx-3.7+j*3.6;
          geo.top(slot,.074,zz+.82,1.78,.43,0x0f162a);
          geo.top(slot,.079,zz+.78,1.66,.3,WHITE,art.equipment[5]);
        }
      }
      for(let t of [-1,1]){
        const xx=x+a*14.3,zz=z+t*7.4;
        geo.rod(xx,.05,zz,xx,4.05,zz,.084,METAL);
        geo.box(xx,4,zz,.56,.22,1.4,0xabdefc);
        glint(xx,4.3,zz,0x4ebcea,3.5,.78);
        spill(xx,.089,zz,13,14,0x58bffa,.32);
        reflection(xx-a*2,zz,5,11,0x66ceff,.35,1);
      }
      tree(x+14*a,z-13,1,false);
      tree(x+14*a,z+13,1,false);
    }
    geo.box(x,.08,z-13,.17,2.8,.17,METAL);
    geo.box(x,2.2,z-13,1.6,1.6,.13,0x5467a4);
    geo.top(x,2.2,z-12.7,1.6,.61,WHITE,art.equipment[3],0,1,1.6);
  }
  function block(x,z) {
    geo.box(x,.004,z,38,.039,38,0x344467,art.sidewalk,null,WHITE);
    const parkSite=zone===2 && (z===81 || (x===-189&&z===-27) || z===-81&&x===-135);
    if(parkSite || (x===81 && z===81)) { park(x,z); return; }
    if(zone===4 && (z===189 || x===-81 || x===135)) { depot(x,z); return; }
    if((x===-81 && z===-81)||(x===189 && z===27)) { court(x,z); return; }
    const core=x===27 && z===27, left=x===-27 && z===27;
    // Dividing the lots differently keeps through alleys open across many blocks.
    const w1=core||left?14.6:pick(11.5,16.4), w2=27.5-w1;
    const d1=core||left?14.2:pick(11.7,16.7), d2=27.5-d1;
    const sizes=[5.2,6.1,6.9,8.3,9.35];
    function height(){
      return zone===4?pick(5.7,7.8):zone===2?pick(4.9,7.3):zone===1?pick(8.1,12.2):choose(sizes);
    }
    const mixed=!core && !left && zone!==3 && rnd()>.44;
    for(let sx of [-1,1]){
      const w=sx<0?w1:w2, u=x+sx*(15.9-w/2);
      if(mixed && rnd()>.5){
        building(u,z,w,31.8,height(),sx,1);
        continue;
      }
      for(let sz of [-1,1]){
        const d=sz<0?d1:d2, v=z+sz*(15.9-d/2);
        if(core&&sx===-1&&sz===-1) {building(u,v,w,d,6.18,sx,sz,0,'radio');continue;}
        if(left&&sx===1&&sz===-1) {building(u,v,w,d,6.69,sx,sz,1,'arcade');continue;}
        if(x===135&&z===-81&&sx===-1&&sz===1) {building(u,v,w,d,7.6,sx,sz,20,'studio');continue;}
        let sign=null;
        if(core&&sx===-1) {building(u,v,w,d,7.75,sx,sz,3,'relay');continue;}
        if(left&&sx===1) sign=2;
        if(x===27 && z===-27 && sx===-1 && sz===1) sign=15;
        if(x===-27 && z===-27 && sx===1 && sz===1) sign=14;
        building(u,v,w,d,height(),sx,sz,sign);
      }
    }
    for(let k of [-1,1]){
      if(zone===2 || (rnd()>.5 && zone!==4 && !left && !core)){
        const xx=x+16.1*k,zz=z+d1-13.7;
        geo.box(xx,.08,zz,1.36,.38,1.36,0x606f7e);
        tree(xx,zz,.87,zone===2);
      }
      if(!mixed && !core && !left) {
        const u=x+w1-13.7,v=z+k*16.06;
        if(rnd()<.35) {tree(u,v,.9);continue;}
        contact(u,.082,v,2,1.6);
        geo.box(u,.08,v,1.6,1,1.25,0x23485e,null,null,0x4c7582);
        geo.top(u,1.095,v,.12,1.26,0x172d4b);
      }
    }
    if(zone===3) {
      market(x,z+17.17,0);
      market(x+(x===135?17.22:-17.22),z,Q);
    }
    if(!mixed){
      for(let j of [-1,1]) for(let l=0;l<2;l++){
        let xx=x+w1-13.7+j*1.81,zz=z-14.7+l*27.8;
        geo.top(xx,.082,zz,.53,1.65,WHITE,art.equipment[1]);
      }
    }
  }
  function shore(x,z,a,w,wharf=false) {
    const c=cos(a),s=sin(a),nx=-s,nz=c;
    const X=(u,v)=>x+u*c+v*nx,Z=(u,v)=>z+u*s+v*nz;
    geo.box(x,-2.3,z,w,2.38,3.2,0x47516b,null,null,0x52637a,a);
    geo.box(X(0,1.18),.08,Z(0,1.18),w,.46,.56,0x4a5974,null,null,0xa4afc6,a);
    geo.top(X(0,-1.24),.092,Z(0,-1.24),w,.1,0xe0b061,null,a);
    for(let j=-24;j<=24;j+=6) {
      geo.box(X(j,1),.09,Z(j,1),.43,.87,.82,0x535b72,null,null,0xc6d3be,a);
      geo.top(X(j,1),.974,Z(j,1),.43,.45,0xffad45,null,a);
      geo.wall(X(j,1.47),.08,Z(j,1.47),2.2,.44,WHITE,art.equipment[5],a);
      if(j%12===0) {
        let col=wharf?0xff7951:0x52cee1;
        glint(X(j,1),1,Z(j,1),col,2.4,.73);
        glow.top(X(j,8),-1.35,Z(j,8),4.7,16,col,art.wet[0],a,.65);
      }
    }
    if(wharf) {
      geo.box(X(0,9),-1.9,Z(0,9),9,1.69,15,0x49506a,null,null,0x5c5363,a);
      for(let j of [-3.9,3.9]) {
        for(let i of [5,10,15]) geo.box(X(j,i),-1.78,Z(j,i),.5,2,.6,0x856250,null,null,0xffcc88,a);
      }
      geo.top(X(0,15.5),-.19,Z(0,15.5),8,.87,WHITE,art.equipment[5],a);
      // Berth crane and its striped jib.
      for(let j of [-2.6,2.6]){
        geo.rod(X(j,5),-.2,Z(j,5),X(0,9),8,Z(0,9),.26,0xbc6841);
        geo.rod(X(j,13),-.2,Z(j,13),X(0,9),8,Z(0,9),.26,0xf28a42);
      }
      geo.box(X(0,9),6.8,Z(0,9),2.1,2.1,2.2,0xd77b46,null,art.windows[3],0xffc082,a);
      geo.box(X(0,15),8.91,Z(0,15),1.1,.82,18,0xe18548,art.equipment[5],null,WHITE,a);
      geo.rod(X(0,9),9.7,Z(0,9),X(0,9),12,Z(0,9),.09,0xb54936);
      geo.rod(X(0,9),12,Z(0,9),X(0,23),9.7,Z(0,23),.05,0x8993ae);
      geo.rod(X(0,23),9,Z(0,23),X(0,23),3,Z(0,23),.055,DARK);
      glint(X(0,9),12,Z(0,9),0xff2655,2.9);
    }
    if(rnd()>.5 || wharf) {
      let u=wharf?10:-8,v=pick(15,24);
      const xx=X(u,v),zz=Z(u,v);
      geo.box(xx,-1.95,zz,4.65,1.68,11.6,0x2f425e,null,null,0x90969f,a);
      geo.box(X(u,v-.8),-.25,Z(u,v-.8),3.8,1.6,5.2,0xe0cab7,null,art.walls[0],0xbccadb,a);
      geo.box(X(u,v-.6),1.35,Z(u,v-.6),2.4,.38,2.7,0x637886,art.equipment[1],null,0xf7fbff,a);
      geo.top(X(u,v+3.6),-.246,Z(u,v+3.6),3.5,3.48,0x40526c,null,a);
      for(let j of [-1,1]) {
        const bx=X(u+j*2,v),bz=Z(u+j*2,v);
        geo.box(bx,-.24,bz,.36,.71,.43,0xffb869);
        glint(bx,.54,bz,0xffbe64,2.8,.8);
      }
    }
  }
  function writeChunk(x,z,i,j) {
    rnd=randomStream(524815+(i+9*j)*93817);
    geo=new Batch(art.white); shade=new Batch(art.white); glow=new Batch(art.white);
    signals=[];
    zone=district(x,z);
    block(x,z);
    junction(x-27,z-27);
    roadway(x-27,z,0);
    roadway(x,z-27,Q);
    if(i===7){
      junction(x+27,z-27);
      roadway(x+27,z,0);
      shore(225.6,z,-Q,54);
    }
    if(j===7){
      junction(x-27,z+27);
      roadway(x,z+27,Q);
      shore(x,225.6,0,54,i%2===1);
    }
    if(j===7&&i===7) junction(x+27,z+27);
    if(i===0) shore(-225.6,z,Q,54);
    if(j===0) shore(x,-225.6,PI,54);
    if(i===0||i===7) {
      for(let k of [-1,1]) {
        if((k<0&&j===0)||(k>0&&j===7)) {
          const xx=i===0?-1:1;
          geo.box(xx*221.6,-2.4,k*225.6,11.2,2.48,3.2,0x41536a,null,null,0x52637a);
          geo.box(xx*225.6,-2.4,k*220,3.2,2.48,8,0x41536a,null,null,0x52637a);
          geo.box(xx*226.78,.08,k*221.5,.56,.46,11.2,0x4b546a,null,null,0xa4afc6);
          geo.box(xx*221.5,.08,k*226.78,11.2,.46,.56,0x4b546a,null,null,0xa4afc6);
          geo.top(xx*220,.091,k*224.36,8,.1,0xe0b061);
          geo.top(xx*224.36,.091,k*220,.1,8,0xe0b061);
          for(const [u,v,angle] of [[220,226.78,0],[226.78,220,Q]]){
            geo.top(xx*u,.55,k*v,5.5,.53,WHITE,art.equipment[5],angle);
          }
          geo.box(xx*226.5,.08,k*226.5,1.05,1.31,1.05,0x374663);
          geo.box(xx*226.5,1.39,k*226.5,.63,.6,.63,0xff9165);
          glint(xx*226.5,2.04,k*226.5,0xff644b,4.8,.85);
          spill(xx*225,.092,k*225,11,12,0xff644b,.38);
        }
      }
    }
    const name='Block '+i+'-'+j;
    const group=new THREE.Group();
    group.name=name; group.matrixAutoUpdate=false;
    const base=geo.mesh(stone,name+' streets');
    const shadow=shade.mesh(dark,name+' occlusion');
    const lit=glow.mesh(light,name+' lighting');
    if(base) group.add(base);
    if(shadow) { shadow.renderOrder=-4; group.add(shadow); }
    if(lit){
      lit.renderOrder=-3;
      group.add(lit);
      if(signals.length)lit.geometry.getAttribute('color').setUsage(THREE.DynamicDrawUsage);
    }
    scene.add(group);
    chunks.push({x,z,group,signals,colors:lit?.geometry.getAttribute('color')});
  }
  for(let i=0;i<8;i++)for(let j=0;j<8;j++) writeChunk((i-3.5)*54,(j-3.5)*54,i,j);
  geo=shade=glow=signals=null;

  const water=new THREE.Mesh(new THREE.PlaneGeometry(880,880),new THREE.ShaderMaterial({
    uniforms:{clock:{value:0}}, fog:false,
    vertexShader:`
      varying vec2 vCoord;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.0);
        vCoord=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec2 vCoord;
      uniform float clock;
      void main(){
        vec2 p=vCoord;
        float tick=clock*0.7;
        float a=sin(p.y*4.+p.x*.73+sin(p.x*.42+tick*.73)*2.+tick);
        float b=sin(p.y*8.8-p.x*1.7-tick+sin(p.x*.86+tick*.37)*1.43);
        float f=.64*a+.36*b;
        float detail=sin(p.x*2.8+p.y*12.3+tick*2.2);
        float brightness=smoothstep(.5,1.1,f*.8+detail*.23);
        vec3 c=mix(vec3(.002,.012,.048),vec3(.006,.052,.106),.5+.5*f);
        c+=vec3(.02,.078,.108)*brightness;
        c=mix(c,vec3(.018,.031,.094),smoothstep(48.,120.,distance(vCoord,cameraPosition.xz)));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  water.name='Harbor';
  water.rotation.x=-Q;
  water.position.y=-1.5;
  scene.add(water);

  function update(x,z,time=0){
    water.visible=Math.abs(x)>116 || Math.abs(z)>116;
    water.material.uniforms.clock.value=time;
    for(const c of chunks){
      c.group.visible=Math.abs(c.x-x)<146 && Math.abs(c.z-z)<116;
      if(!c.group.visible || !c.signals.length)continue;
      let changed=false;
      for(const signal of c.signals) {
        const phase=(time+signal.phase)%12;
        let value=phase<=5.2?2:phase<6?1:0;
        if(signal.state===value)continue;
        signal.state=value;
        const arr=c.colors.array;
        for(let k=0;k<3;k++){
          const j=(signal.first+k*12)*4+3;
          let vis=value===k?65535:0;
          for(let a=0;a<16;a+=4) {
            arr[j+a]=vis;arr[j+a+16]=vis*.85;arr[j+a+32]=vis*.45;
          }
        }
        changed=true;
      }
      if(changed)c.colors.needsUpdate=true;
    }
  }
  update(3.6,16,0);
  return {buildings,update};
}
