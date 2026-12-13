// Midnight Relay — faceted coachwork, pedestrians and light cards.
// Distances are metres, with local -Z forward. Each actor uses two draw calls.
// Geometries are cached by body type. The individual actor owns only uniforms.
import * as THREE from 'three';

const DARK=0x101422, INK=0x070b15, RUBBER=0x191d2a, SLATE=0x384057;
const PAINT=-1, GLASS=-2, ALLOY=-3, LAMP=-4, BRAKE=-5, RED=-6, BLUE=-7,
      GOLD=-8, SHADE=-9, TRIM=-10, COOL=-11;
const swatch={
  [PAINT]:[1,1,1,1], [SHADE]:[.64,.62,.66,1],
  [GLASS]:[.008,.03,.062,2], [ALLOY]:[.59,.7,.82,3],
  [LAMP]:[.84,1.08,1.23,4], [BRAKE]:[1,.014,.038,5],
  [RED]:[1,.025,.052,6], [BLUE]:[.04,.28,1,7], [GOLD]:[1,.48,.027,4],
  [TRIM]:[.027,.044,.076,3], [COOL]:[.15,.72,.94,4]
};
const Y=[0,1,0], Z=[0,0,1], NY=[0,-1,0], NZ=[0,0,-1];
const mix=(a,b,t)=>a+(b-a)*t;
const cached = new Map();
function color(c) {
  if(!swatch[c]) swatch[c]=[...new THREE.Color(c).toArray(),0];
  return swatch[c];
}
const zero=[0,0,0,0];

// The small mesh writer emits flat normals and picks outward winding from a hint.
class Body {
  constructor() {
    this.pos=[]; this.norm=[]; this.surf=[]; this.rig=[]; this.indices=[]; this.pivot=zero;
  }
  face(a,b,c,d,m,hint=Y) {
    let u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2];
    let p=c[0]-a[0],q=c[1]-a[1],r=c[2]-a[2];
    let x=v*r-w*q,y=w*p-u*r,z=u*q-v*p;
    const flip=(x*hint[0]+y*hint[1]+z*hint[2])<0;
    const f=(flip?-1:1)/(Math.hypot(x,y,z)||1);
    const mat=color(m), i=this.pos.length/3;
    this.indices.push(i,i+1,i+2);
    if(d)this.indices.push(i+2,i+3,i);
    for(const pt of d?(flip?[a,d,c,b]:[a,b,c,d]):(flip?[a,c,b]:[a,b,c])) {
      this.pos.push(...pt); this.norm.push(x*f,y*f,z*f);
      this.surf.push(...mat); this.rig.push(...this.pivot);
    }
  }
  box(x,y,z,w,h,d,m) {
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,f=z-d/2,k=z+d/2;
    this.face([l,t,f],[r,t,f],[r,t,k],[l,t,k],m);
    this.face([l,b,f],[r,b,f],[r,b,k],[l,b,k],m,NY);
    this.face([l,b,f],[r,b,f],[r,t,f],[l,t,f],m,NZ);
    this.face([l,b,k],[r,b,k],[r,t,k],[l,t,k],m,Z);
    for(const a of [l,r]) this.face([a,b,f],[a,b,k],[a,t,k],[a,t,f],m,[a-x,0,0]);
  }
  // Bevelled footprint. Rows are [height, half-width, z-front, z-back, bevel].
  loft(rows,sides,top=sides[sides.length-1]) {
    let prev;
    for(let i=0;i<rows.length;i++) {
      const [y,w,f,k,s]=rows[i];
      const row=[[-w+s,y,f],[w-s,y,f],[w,y,f+s],[w,y,k-s],[w-s,y,k],[-w+s,y,k],[-w,y,k-s],[-w,y,f+s]];
      if(prev) for(let j=0;j<8;j++){
        const t=(j+1)%8;
        const hint=[row[t][2]-row[j][2],0,row[j][0]-row[t][0]];
        this.face(prev[j],prev[t],row[t],row[j],sides[i-1],hint);
      }
      prev=row;
    }
    if(top!==null) for(let i=1;i<7;i++)this.face(prev[0],prev[i],prev[i+1],null,top);
  }
  mesh(){
    const g=new THREE.BufferGeometry();
    for(const [key,src,n] of [['position',this.pos,3],['normal',this.norm,3],['surface',this.surf,4],['rig',this.rig,4]])
      g.setAttribute(key,new THREE.Float32BufferAttribute(src,n));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

// One draw for shadows, tapered headlight patches, brake spill and soft halos.
// Curtain lights are camera-aligned but remain depth tested against the body.
class Cards {
  constructor(){this.pos=[]; this.uv=[]; this.data=[];}
  card(x,y,z,w,d,kind,power=1,endWidth=w,billboard=false) {
    for(const [u,v] of [[-1,0],[1,0],[1,1],[1,1],[-1,1],[-1,0]]) {
      this.pos.push(x+(billboard?0:u*(v?endWidth:w)),y,z+(billboard?0:v*d));
      this.uv.push(u,v);
      this.data.push(kind,power,billboard?w:0,billboard?d:0);
    }
  }
  glow(x,y,z,w,d,kind,power){ this.card(x,y,z,w,d,kind,power,w,true); }
  pool(x,z,w,d,kind,power){ this.card(x,.099,z-d,w,d*2,kind,power); }
  mesh(){
    const g=new THREE.BufferGeometry();
    for(const [key,src,n] of [['position',this.pos,3],['uv',this.uv,2],['card',this.data,4]])
      g.setAttribute(key,new THREE.Float32BufferAttribute(src,n));
    g.computeBoundingSphere();
    g.boundingSphere.radius+=1;
    return g;
  }
}

const solidVertex=`
  #include <fog_pars_vertex>
  attribute vec4 surface, rig;
  uniform vec3 paint;
  uniform vec4 motion; // wheel spin, steer, gait, step lift
  uniform vec3 lights; // brakes, red strobe, blue strobe
  varying vec3 vN, vWorld, vBase;
  varying vec2 vFinish;
  vec2 rot(vec2 p, float angle) {
    float s=sin(angle), c=cos(angle);
    return vec2(c*p.x-s*p.y,s*p.x+c*p.y);
  }
  void main(){
    vec3 pt=position, n=normal;
    if(rig.w!=0.) {
      pt-=rig.xyz;
      if(rig.w<=2. && rig.w>0.) {
        pt.yz=rot(pt.yz,motion.x);
        n.yz=rot(n.yz,motion.x);
        if(rig.w<1.5) {
          pt.xz=rot(pt.xz,motion.y);
          n.xz=rot(n.xz,motion.y);
        }
      } else {
        float stride=(abs(rig.w)<3.5?-.80:1.)*sign(rig.w)*motion.z;
        pt.yz=rot(pt.yz,stride);
        n.yz=rot(n.yz,stride);
      }
      pt+=rig.xyz;
    }
    pt.y+=motion.w;
    float m=surface.a;
    vBase=surface.rgb;
    vFinish=vec2(0.);
    if(m<3.5) {
      if(m==1.) vBase*=paint;
      vec3 wn=normalize(mat3(modelMatrix)*n);
      float sun=max(0.,dot(wn,vec3(-.48,.83,.28)));
      vBase*=mix(vec3(.18,.14,.29),vec3(.66,.75,.97),wn.y*.5+.5)+sun*vec3(.70,.63,.56);
      vBase*=.66+.34*smoothstep(.1,.97,pt.y);
      vFinish=vec2(m==2.?1.:m==3.?.36:m==1.?.065:0.,m==2.?1.:0.);
    } else {
      if(m==5.) vBase*=mix(vec3(.65,.57,.52),vec3(1.7,5.,2.),lights.x);
      if(m==6.) vBase*=mix(.18,2.1,lights.y);
      if(m==7.) vBase*=mix(.20,2.1,lights.z);
    }
    vN=mat3(modelMatrix)*n;
    vec4 wp=modelMatrix*vec4(pt,1.);
    vWorld=wp.xyz;
    vec4 mvPosition=viewMatrix*wp;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;
const solidFragment=`
  #include <fog_pars_fragment>
  varying vec3 vN, vWorld, vBase;
  varying vec2 vFinish;
  void main(){
    vec3 rgb=vBase;
    if(vFinish.x>0.) {
      vec3 n=normalize(vN), view=normalize(cameraPosition-vWorld);
      vec3 ray=reflect(-view,n);
      float edge=1.-clamp(dot(n,view),0.,1.);
      float line=fract(dot(ray,vec3(.95,.85,-.48))+dot(vWorld.xz,vec2(.033,.019)));
      vec3 sky=mix(vec3(.04,.012,.095),vec3(.068,.26,.38),smoothstep(.12,.93,ray.y));
      float band=1.-smoothstep(.013,.035,abs(line-.66));
      float fill=1.-smoothstep(.07,.12,abs(line-.50));
      sky+=vec3(.24,.48,.62)*(.35*band+.32*fill);
      sky+=vec3(.61,.048,.29)*(1.-smoothstep(.015,.052,abs(line-.20)));
      if(vFinish.y>.5) {
        float a=fract(dot(vWorld,vec3(.46,.51,-.29))+dot(ray,vec3(.7,.25,.1)));
        sky*=.57;
        sky+=vec3(.038,.103,.164)*(1.-smoothstep(.052,.062,abs(a-.23)));
        sky+=vec3(.058,.142,.172)*(1.-smoothstep(.011,.016,abs(a-.312)));
        sky+=vec3(.098,.011,.061)*(1.-smoothstep(.041,.055,abs(a-.79)));
      }
      rgb+=sky*(vFinish.x+.48*edge*edge);
      rgb+=vec3(.72,.84,1.)*smoothstep(.985,1.,dot(ray,vec3(-.48,.83,.28)))*.63;
    }
    gl_FragColor=vec4(rgb,1.);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;
const cardVertex=`
  #include <fog_pars_vertex>
  attribute vec4 card;
  uniform vec3 lights;
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vKind;
  void main(){
    vUv=uv;
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    if(card.z>0.) {
      mvPosition.xy+=vec2(uv.x*card.z,(uv.y-.5)*card.w);
      mvPosition.z+=.08;
    }
    vKind=card.x;
    vTint=vec4(.001,.003,.011,card.y);
    if(card.x>0.) vTint.rgb=vec3(.52,.88,1.);
    if(card.x==2.) vTint*=vec4(1.6,.025,.06,.30+.70*lights.x);
    if(card.x==3.) vTint=vec4(1.,.017,.065,card.y*lights.y);
    if(card.x==4.) vTint=vec4(.03,.30,1.,card.y*lights.z);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;
const cardFragment=`
  #include <fog_pars_fragment>
  varying vec2 vUv;
  varying vec4 vTint;
  varying float vKind;
  void main(){
    vec2 a=abs(vec2(vUv.x,vUv.y*2.-1.));
    float r=dot(a,a);
    float f=max(0.,1.-r);
    float intensity=f*f*f;
    if(vKind<.5) {
      vec2 b=max(vec2(0.),a-vec2(.62,.69));
      intensity=1.-smoothstep(.04,.31,length(b));
    }
    if(abs(vKind-1.)<.5) {
      intensity=(1.-smoothstep(.12,1.,a.x))*(1.-smoothstep(.0,1.,vUv.y));
      intensity*=.85+.15*(1.-smoothstep(.45,.62,a.x));
    }
    gl_FragColor=vec4(vTint.rgb,vTint.a*intensity);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;
function actor(key,build,tint) {
  if(!cached.has(key)){
    const b=new Body(), c=new Cards();
    build(b,c);
    cached.set(key,[b.mesh(),c.mesh()]);
  }
  const geo=cached.get(key);
  const group=new THREE.Group();
  const uniforms={...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    paint:{value:new THREE.Color(tint)}, lights:{value:new THREE.Vector3()},
    motion:{value:new THREE.Vector4(0,0,0,0)}};
  const body=new THREE.Mesh(geo[0],new THREE.ShaderMaterial({
    uniforms, fog:true, vertexShader:solidVertex,fragmentShader:solidFragment
  }));
  const cards=new THREE.Mesh(geo[1],new THREE.ShaderMaterial({
    uniforms, fog:true, vertexShader:cardVertex,fragmentShader:cardFragment,
    transparent:true, depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true
  }));
  group.add(body,cards);
  group.userData.setColor=hex=>uniforms.paint.value.set(hex);
  group.userData.dispose=()=>{body.material.dispose();cards.material.dispose();};
  return {group,lights:uniforms.lights.value,motion:uniforms.motion.value};
}

const styles={
  // half-width, front/rear ends, axles, bonnet, roof, glass. Roof stations
  // describe windscreen sill, front and rear roof edges and rear sill.
  comet:  {w:1.08,f:-2.30,k:2.27,a:-1.43,b:1.43,h:.986,roof:1.49,glass:[-.93,-.19,.66,1.57],nose:.79},
  compact:{w:1.00,f:-2.02,k:1.96,a:-1.25,b:1.23,h:1.02,roof:1.65,glass:[-1.04,-.45,1.23,1.72],nose:.82},
  turbo:  {w:1.13,f:-2.32,k:2.24,a:-1.40,b:1.43,h:.938,roof:1.39,glass:[-1.10,-.22,.60,1.50],nose:.65},
  sedan:  {w:1.06,f:-2.28,k:2.33,a:-1.42,b:1.40,h:1.024,roof:1.60,glass:[-1.13,-.44,.93,1.77],nose:.83},
  van:    {w:1.09,f:-2.31,k:2.37,a:-1.48,b:1.51,h:1.085,roof:2.13,glass:[-1.90,-1.42,2.07,2.28],nose:.95}
};
function wheel(b,side,axle,front,w,sport) {
  const radius=.40, cx=(w-.102)*side;
  b.pivot=[cx,radius,axle,front?1:2];
  const count=sport?16:12;
  const at=(u,r,ang)=>[cx+u*side,radius+r*Math.cos(ang),axle+r*Math.sin(ang)];
  const ring=[[ -.184,.33],[-.154,radius],[.128,radius],[.171,.36],[.171,.298],[.177,.275],[.155,.237]];
  for(let i=0;i<count;i++) {
    const a=i*2*Math.PI/count,e=(i+1)*2*Math.PI/count;
    const n=[0,Math.cos((a+e)/2),Math.sin((a+e)/2)];
    const out=[side,0,0];
    for(let j=1;j<ring.length;j++) {
      const [u,r]=ring[j-1], [t,s]=ring[j];
      b.face(at(u,r,a),at(t,s,a),at(t,s,e),at(u,r,e),[0,RUBBER,0x171924,0x262634,RUBBER,ALLOY,TRIM][j],j===1?[-side,0,0]:j===2?n:out);
    }
    b.face(at(.155,.237,a),at(.155,.237,e),at(.155,0,0),null,INK,out);
    b.face(at(-.184,.33,a),at(-.184,.33,e),at(-.184,0,0),null,INK,[-side,0,0]);
    if(i%2===0){
      b.face(at(.17,.045,a-.4),at(.17,.256,a-.18),at(.17,.256,a+.075),at(.17,.045,a+.4),sport?ALLOY:0x96a6b8,out);
      b.face(at(.19,.075,a),at(.19,.075,a+4*Math.PI/count),at(.19,0,0),null,sport?GOLD:ALLOY,out);
    }
  }
  b.pivot=zero;
}

function shell(b,type,s,sport) {
  const {w,f,k,a,b:rear,h,nose}=s;
  const van=type==='van', police=type==='police', comet=type==='comet', turbo=type==='turbo';
  const deckWidth=w-.139;
  const hood=police?0x19243e:PAINT;
  const crease=turbo?f+.92:van?f+.38:f+.79;
  const height=z=>mix(nose,h,THREE.MathUtils.clamp((z-f)/(crease-f),0,1));
  // Sheet metal over the four wheel wells. The strips continue unbroken
  // through the arch flares, so no tyre pokes through the top surfaces.
  const points=[f,f+.111,f+.32,crease,k-.32,k-.111,k];
  const profile=[[-.49,.22],[-.46,.49],[-.39,.65],[-.25,.79],[0,.86],[.25,.79],[.39,.65],[.46,.49],[.49,.22]];
  for(const z of [a,rear])for(const [off] of profile) points.push(z+off);
  const stations=[...new Set(points)].sort((u,v)=>u-v);
  function cross(z,sign) {
    const rel=Math.min(Math.abs(z-a),Math.abs(z-rear));
    const rounded=Math.max(0,.111-Math.min(z-f,k-z));
    let bottom=.22;
    if(rel<.49) for(let i=5;i<profile.length;i++){
      const [u,p]=profile[i-1],[v,q]=profile[i];
      if(rel<=v){bottom=mix(p,q,(rel-u)/(v-u));break;}
    }
    const flair=.07*Math.max(0,1-(rel/.49)**2);
    const wide=w+flair-rounded;
    const y=height(z);
    const bevel=Math.min(.065,Math.max(.022,(y-bottom-.03)*.48));
    return [[sign*(wide-.066),bottom-.012,z],[sign*wide,bottom+.017,z],
      [sign*(wide+.003),bottom+.05,z],[sign*(wide-.01),y-bevel,z],
      [sign*deckWidth,y,z]];
  }
  for(const sign of [-1,1]){
    const out=[sign,0,0];
    const rows=stations.map(z=>cross(z,sign));
    for(let j=1;j<rows.length;j++){
      const l=rows[j-1],r=rows[j];
      for(let i=0;i<4;i++) b.face(l[i],r[i],r[i+1],l[i+1],
        [INK,DARK,PAINT,PAINT][i],i===3?Y:out);
    }
    const gap=rear-a-1.0,mid=(rear+a)/2;
    b.box(sign*(w-.016),.245,mid,.17,.097,gap+.04,sport?DARK:SHADE);
    b.box(sign*(w+.058),.304,mid,.045,.054,gap+.03,PAINT);
    if(sport) {
      b.box(sign*(w+.065),.37,mid,.02,.045,gap,DARK);
      b.box(sign*(w+.062),.415,mid,.025,.014,gap,ALLOY);
    }
    // Recessed door handles and window sill trim.
    const handle=(z)=>{
      b.box(sign*(w+.001),h-.175,z,.035,.061,.211,TRIM);
      b.box(sign*(w+.019),h-.159,z,.017,.019,.146,ALLOY);
    };
    handle(sport?.492:van?-.61:-.033);
    if(!sport) handle(van?-.093:.82);
    b.box(sign*(w-.048),h-.034,0,.057,.038,1.90,DARK);
    if(comet) {
      // Cut-vinyl rally numbers and tapered striping on each door. Lettering
      // is built from quads to stay legible at the low title-screen angle.
      const pt=(x,y,lift=.012)=>[sign*(w+lift-.017*(y-.41)),y,x];
      const mark=(x,y,r,t,ink,lift=.012,slant=.19)=>{
        const z=(a,b)=>pt(a-sign*slant*(b-.49),b,lift);
        b.face(z(x,y),z(r,y),z(r,t),z(x,t),ink,out);
      };
      for(const x of [-.841,.826])mark(x,.415,x+.011,.921,SHADE,.01,0);
      mark(-.812,.423,.865,.496,DARK);
      mark(-.798,.505,.874,.528,ALLOY);
      mark(.426,.521,.862,.578,DARK);
      mark(.568,.584,.865,.637,DARK);
      mark(.703,.644,.882,.696,DARK);
      const digit=(x,y,r,t)=>mark(-.562-sign*(x-.151),y,-.562-sign*(r-.151),t,DARK,.017);
      digit(0,.575,.139,.61);
      digit(0,.737,.139,.773);
      digit(0,.608,.037,.739);
      digit(.103,.608,.14,.739);
      digit(.168,.737,.301,.773);
      digit(.264,.575,.301,.74);
      mark(-.736,.798,-.383,.819,DARK,.012,0);
      mark(-.735,.831,-.661,.852,COOL,.012,0);
      mark(-.642,.831,-.537,.852,ALLOY,.012,0);
      for(const [z,m] of [[f+.217,GOLD],[k-.212,BRAKE]]) {
        b.box(sign*(w-.005),.614,z,.045,.082,.163,DARK);
        b.box(sign*(w+.019),.611,z,.017,.049,.129,m);
      }
    }
    if(turbo) {
      const pt=(y,z)=>[sign*(w+.032),y,z];
      b.face(pt(.38,.41),pt(.78,.27),pt(.775,.947),pt(.409,.903),TRIM,out);
      b.face(pt(.49,.47),pt(.685,.38),pt(.729,.826),pt(.457,.877),INK,out);
    }
    if(type==='taxi') {
      for(let i=0;i<16;i++) b.box(sign*(w+.008),.566+.091*(i%2),-.855+.112*i,.022,.091,.112,DARK);
    }
    if(police) {
      b.box(sign*(w+.007),.585,mid,.022,.208,gap,0x183467);
      b.box(sign*(w+.022),.457,mid,.015,.028,gap,GOLD);
      for(let i=0;i<3;i++){
        const z=-.565+.163*i,pt=(dy,dz)=>[sign*(w+.027),dy,z+dz];
        b.face(pt(.483,.089),pt(.694,-.022),pt(.694,.095),pt(.483,.204),0xf0f6fe,out);
      }
    }
  }
  // Undertray and front/rear facias.
  b.box(0,.42,(f+k)/2,w*2-.77,.37,k-f-.1,INK);
  b.box(0,.477,(rear+a)/2,w*2-.05,.46,rear-a-1.02,SHADE);
  for(const [z,dir,y] of [[f,NZ,nose],[k,Z,h]]){
    const u=w-.111;
    b.face([-u,.22,z],[u,.22,z],[u,y-.065,z],[-u,y-.065,z],PAINT,dir);
    b.face([-u,y-.065,z],[u,y-.065,z],[deckWidth,y,z],[-deckWidth,y,z],PAINT,dir);
    b.box(0,.218,z+(z===f?.068:-.075),w*2-.085,.095,.24,DARK);
    b.box(0,.292,z+(z===f?.071:-.08),w*2-.14,.068,.202,PAINT);
  }
  const deck=(x0,x1,z0,z1,c,lift=0)=>{
    const pt=(x,z)=>[x,height(z)+lift,z];
    if(z0<crease && z1>crease){deck(x0,x1,z0,crease,c,lift); deck(x0,x1,crease,z1,c,lift); return;}
    b.face(pt(x0,z0),pt(x1,z0),pt(x1,z1),pt(x0,z1),c);
  };
  deck(-deckWidth,deckWidth,f,k,hood);
  if(comet) {
    for(const [x,t] of [[-.525,.229],[-.234,.052]]) {
      deck(x,x+t,f,k,DARK,.009);
      b.box(x+t/2,.56,f-.006,t,nose-.46,.015,DARK);
      b.box(x+t/2,.637,k+.007,t,h-.307,.016,DARK);
    }
    for(const x of [-.773,.57]) {
      deck(x,x+.016,f+.35,-1.01,SHADE,.017);
      for(let j=0;j<5;j++)deck(x+.025,x+.16,-1.35+j*.067,-1.315+j*.067,TRIM,.019);
    }
    deck(-.112,.324,-1.854,-1.41,SHADE,.014);
    for(let j=0;j<5;j++)deck(-.089,.307,-1.812+j*.077,-1.77+j*.077,DARK,.021);
  } else if(turbo) {
    for(const q of [-1,1]){
      deck(.039*q,.206*q,f,k,DARK,.009);
      for(let j=0;j<7;j++)deck(.281*q,.733*q,1.53+j*.079,1.578+j*.079,INK,.018);
      for(let j=0;j<3;j++)deck(.369*q,.595*q,-1.72+j*.118,-1.642+j*.118,TRIM,.018);
    }
  }
  return height;
}

function canopy(b,type,s) {
  const {w,roof:r,h,glass:[f,a,t,k]}=s;
  const van=type==='van',comet=type==='comet',turbo=type==='turbo';
  const p=w-(van?.041:.099), q=w-(van?.095:turbo?.338:.242);
  const bodyColor=type==='police'?0xf6f8ff:PAINT;
  const top=r-.083;
  // Dark seal over the deck, inset glass and painted roof cap.
  b.loft([[h,p+.012,f-.04,k+.027,.084],[h+.041,p,f,k,.087],[top,q,a,t,.078],
    [r-.022,q-.012,a+.041,t-.041,.079],[r,q-.075,a+.087,t-.079,.07]],
    [DARK,GLASS,bodyColor,bodyColor],bodyColor);
  for(const side of [-1,1]) {
    const out=[side,0,0];
    for(const [l,u,dir] of [[f,a,-1],[k,t,1]]){
      const pt=(base,delta)=>base?[p*side,h+.04,l+delta*dir]:[q*side,top,u+delta*dir];
      const post=(base,amount)=>{const v=pt(base,0);v[0]=side*((base?p:q)-amount);v[2]+=dir*.008;return v;};
      b.face(post(true,.121),post(false,.120),pt(false,-.072),pt(true,-.077),PAINT,[side,0,dir]);
      const near=pt(true,-.072),far=pt(false,-.060);
      near[0]+=side*.011; far[0]+=side*.011;
      const v=comet?.36:van?.10:.151;
      b.face(near,far,[far[0],top,far[2]-dir*v],[near[0],near[1],near[2]-dir*v],dir===1?bodyColor:DARK,out);
    }
    const split=comet?.47:turbo?.352:van?-.45:.106;
    const sideStrip=(base0,top0,base1,top1,m)=>{
      b.face([(p+.008)*side,h+.041,base0],[(q+.008)*side,top,top0],
        [(q+.008)*side,top,top1],[(p+.008)*side,h+.041,base1],m,out);
    };
    sideStrip(split,split-.037,split+.098,split+.055,DARK);
    if(van){
      sideStrip(-.48,-.48,k-.081,t-.084,bodyColor);
      b.box(side*(p-.006),1.54,.86,.052,.161,2.39,0x1b5073);
      b.box(side*(p+.004),1.405,.86,.052,.069,2.39,COOL);
    }
    const edge=side*(w+.054), mz=f+.289;
    b.box(side*(w-.053),h+.122,mz,.287,.076,.079,TRIM);
    b.box(edge,h+.167,mz,.204,.116,.168,DARK);
    b.box(edge,h+.20,mz-.031,.207,.091,.12,bodyColor);
    b.box(edge,h+.165,mz+.09,.153,.069,.019,ALLOY);
  }
  for(const [l,u,dir] of [[f,a,-1],[k,t,1]]){
    const glass=(lo,hi,m)=>{
      const pt=(u1,x)=>[mix(p-.09,q-.084,u1)*x,
        mix(h+.041,top,u1)+.007,mix(l,u,u1)+dir*.007];
      b.face(pt(lo,-1),pt(hi,-1),pt(hi,1),pt(lo,1),m,[0,.5,dir]);
    };
    glass(0,.076,DARK);
    glass(.876,1,dir===-1?0x16314a:TRIM);
    if(dir===-1)glass(.87,.889,0x427694);
    if(dir===1&&van)glass(.01,.987,bodyColor);
  }
  if(comet || turbo) {
    // Rear windscreen blinds sit proud of the glass.
    for(let i=0;i<7;i++) {
      const n=.103+.127*i;
      const bw=mix(q-.055,p-.066,n);
      const z=mix(t,k,n),y=mix(top,h+.041,n)+.029;
      b.box(0,y,z,bw*2,.034,.101,DARK);
      b.box(0,y+.017,z+.034,bw*2,.011,.018,SLATE);
    }
    if(comet) {
      for(const [x,width] of [[-.525,.229],[-.234,.052]])
        b.box(x+width/2,r-.002,(a+t)/2,width,.019,t-a-.125,DARK);
    } else {
      for(const side of [-1,1])b.box(.1225*side,r-.004,(a+t)/2,.167,.021,t-a-.126,DARK);
      b.box(0,r+.008,.323,.534,.056,.314,TRIM);
      b.box(0,r+.01,.174,.395,.041,.034,INK);
    }
  } else if(type==='compact' || van) {
    for(const side of [-1,1]) b.box(side*(q-.137),r+.026,(a+t)/2,.056,.091,t-a-.26,TRIM);
    if(van)for(let i=0;i<6;i++)b.box((i-2.5)*.211,r+.012,.46,.049,.034,2.24,SHADE);
    else b.box(0,r+.011,.23,.861,.037,.685,GLASS);
  }
}

function lamps(b,c,type,s,height) {
  const {w,f,k,h,nose,roof}=s;
  const van=type==='van', comet=type==='comet', turbo=type==='turbo';
  const sport=comet||turbo;
  c.card(0,.096,f-.48,w+.46,k-f+.94,0,.76);
  c.card(0,.094,f-.14,w+.24,k-f+.28,0,.60);
  b.box(0,.432,f-.012,turbo?1.79:1.057,.209,.066,INK);
  for(let i=0;i<3;i++)b.box(0,.359+.061*i,f-.051,.948,.019,.024,SLATE);
  b.box(0,comet?.611:nose-.174,f-.024,w*2-.284,comet?.111:.201,.067,INK);
  b.box(0,h-.223,k+.019,w*2-(van?.59:.283),.267,.093,TRIM);
  b.box(0,.37,k+.001,w*2-.29,.093,.134,DARK);
  for(const sign of [-1,1]) {
    const x=(w-.39)*sign;
    let lampY=nose-.173, lampZ=f-.059;
    if(comet) {
      // Raised pop-up lamps, with a painted shell over a black receiver.
      lampZ=f+.202; lampY=height(lampZ)+.123;
      const l=x-.213,r=x+.213,z=lampZ+.029,end=lampZ+.469;
      const p=lampY+.145;
      for(const edge of [l,r]){
        b.face([edge,p,z],[edge,height(end)+.021,end],[edge,height(z)-.021,z],null,
          DARK,[edge-x,0,0]);
      }
      b.face([l,p,z],[r,p,z],[r,height(end)+.021,end],[l,height(end)+.021,end],PAINT);
      b.box(x,lampY,z,.42,.269,.056,DARK);
      b.box(x,lampY,z-.03,.356,.203,.031,ALLOY);
      b.box(x,lampY,z-.052,.292,.143,.028,LAMP);
      b.box(x,lampY+.135,z,.433,.021,.08,PAINT);
      b.box(x,.598,f-.064,.309,.074,.026,GOLD);
      b.box(x,.421,f-.046,.277,.139,.082,DARK);
      b.box(x,.42,f-.089,.209,.094,.036,GOLD);
      c.glow(x,.445,f-.114,.264,.296,2,.126);
    } else if(turbo) {
      lampY=nose+.077; lampZ=f+.087;
      const pt=(x0,z0,e)=>[x0*sign,height(z0)+e,z0];
      b.face(pt(.407,f,.003),pt(.932,f,.004),pt(.928,f+.40,.011),pt(.655,f+.21,.011),INK);
      b.face(pt(.496,f+.039,.023),pt(.898,f+.039,.023),pt(.913,f+.231,.023),pt(.675,f+.135,.023),LAMP);
      b.box(x,nose-.038,f-.031,.504,.055,.066,LAMP);
      b.box(x,nose-.132,f-.051,.379,.09,.044,INK);
    } else {
      b.box(x,lampY,f-.062,.459,.209,.045,ALLOY);
      b.box(x,lampY,f-.089,.371,.144,.027,LAMP);
      b.box(x+sign*.201,lampY,f-.11,.08,.138,.02,GOLD);
    }
    c.card(x,.102,f-.04,.53,-7.89,1,.29,2.694);
    c.pool(x,f-.343,1.04,2.36,8,.196);
    c.glow(x,lampY,lampZ-.059,.751,.792,8,.396);
    c.glow(x,lampY,lampZ-.078,.874,.143,8,.554);

    const tailX=(w-.492)*sign;
    if(van) {
      b.box(sign*.867,.769,k+.046,.152,.388,.056,BRAKE);
      b.box(sign*.867,.978,k+.039,.152,.091,.057,GOLD);
      const glassPt=(x,a)=>[sign*x,mix(h+.041,roof-.083,a)+.014,mix(s.glass[3],s.glass[2],a)+.018];
      b.face(glassPt(.037,.156),glassPt(.037,.803),glassPt(.815,.803),glassPt(.815,.156),GLASS,Z);
    } else {
      b.box(tailX,h-.212,k+.078,.601,.19,.037,INK);
      if(turbo) {
        for(let i=0;i<3;i++)b.box(tailX+sign*.179*(i-1),h-.208,k+.099,.118,.148,.031,BRAKE);
      } else {
        b.box(tailX,h-.178,k+.102,.557,.062,.032,BRAKE);
        b.box(tailX-sign*.142,h-.253,k+.102,.242,.047,.032,BRAKE);
        b.box(tailX+sign*.148,h-.253,k+.102,.222,.047,.032,GOLD);
        b.box(tailX,h-.21,k+.119,.038,.179,.016,INK);
      }
    }
    c.pool(tailX,k+.667,1.212,1.792,2,.49);
    c.glow(tailX,h-.191,k+.148,.69,.601,2,.52);
    if(sport || sign>0) {
      b.box(x,.243,k+.068,.239,.144,.138,ALLOY);
      b.box(x,.244,k+.133,.181,.108,.041,INK);
    }
  }
  // Plate, crest and panel seams.
  b.box(0,h-.213,k+.081,.483,.167,.038,0xe2e8c9);
  for(let i=0;i<6;i++) b.box((i-2.5)*.061,h-.209,k+.104,.026,i===2?.044:.095,.012,DARK);
  b.box(0,nose-.17,f-.069,.102,.056,.033,GOLD);
  if(sport){
    const p=k-.229, y=h+(turbo?.152:.282);
    for(const sign of [-1,1]) {
      b.box(sign*.609,(h+y)*.5,p,.082,y-h,.168,TRIM);
      b.box(sign*(w-.084),y,p,.079,.161,.372,comet?PAINT:DARK);
    }
    b.box(0,y-.024,p,w*2-.13,.041,.299,DARK);
    b.box(0,y+.016,p,w*2-.19,.067,.263,comet?PAINT:TRIM);
    b.box(0,y+.012,p+.136,.673,.037,.023,BRAKE);
    if(comet){
      b.box(-.411,y+.054,p,.229,.018,.261,DARK);
      b.box(-.208,y+.054,p,.052,.018,.261,DARK);
    }
  }
  if(type==='taxi'){
    b.box(0,roof+.03,.162,.831,.087,.376,TRIM);
    b.box(0,roof+.139,.162,.695,.184,.27,GOLD);
    for(const sign of [-1,1]){
      const z=.162+sign*.141;
      b.box(0,roof+.14,z,.573,.111,.016,DARK);
      for(let i=0;i<4;i++)b.box((i-1.5)*.108,roof+.14,z+sign*.012,.061,.071,.015,GOLD);
    }
  }
  if(type==='police') {
    b.box(0,roof+.062,.177,1.596,.097,.309,TRIM);
    b.box(0,roof+.176,.177,.337,.149,.246,ALLOY);
    for(const sign of [-1,1]) {
      const m=sign<0?RED:BLUE,kind=sign<0?3:4;
      b.box(.481*sign,roof+.18,.177,.593,.151,.242,m);
      b.box(.296*sign,.499,f-.073,.237,.071,.037,m);
      c.glow(.524*sign,roof+.267,.177,1.985,2.543,kind,.516);
      c.glow(.524*sign,roof+.267,.177,1.334,.237,kind,.78);
      c.pool(1.64*sign,.177,2.481,3.365,kind,.41);
    }
  }
}

export function makeCar(type='comet',colorHex) {
  const s=styles[type]||styles.sedan;
  const sport=type==='comet'||type==='turbo';
  const tint=type==='police'?0xf6f8ff:colorHex??(type==='taxi'?0xff9127:0xffc416);
  const {group,motion,lights}=actor('car:'+type,(b,c)=>{
    const height=shell(b,type,s,sport);
    canopy(b,type,s);
    lamps(b,c,type,s,height);
    for(const sign of [-1,1]){
      wheel(b,sign,s.a,true,s.w,sport);
      wheel(b,sign,s.b,false,s.w,sport);
    }
  },tint);
  let lastTime;
  group.userData.update=(time,speed=0,braking=false,steer=0)=>{
    const dt=Math.min(.12,Math.max(0,time-(lastTime??time)));
    lastTime=time;
    motion.x=(motion.x-speed*dt*2.5)%(Math.PI*2);
    motion.y=THREE.MathUtils.clamp(steer,-1,1)*.392;
    lights.x=braking?1:0;
    if(type==='police'){
      const tick=Math.floor(time*15)%10;
      lights.y=tick===0 || tick===2 ?1:.047;
      lights.z=tick===5 || tick===7 ?1:.047;
    }
  };
  group.userData.update(0);
  return group;
}

const shirts=[0x48d1c0,0xf28771,0x9560be,0x678ff8,0xebe6cc,0xd14666,0x2f476e,0x7cb471,0xc39e80,0x879abb];
function human(b,c,hero,variant) {
  const hair=hero?0x202238:[0x231923,0x4d2c24,0x3b385c,0xb77046,0x16182a,0x211c23][variant];
  const skin=hero?0xe4a580:[0xdd9d78,0xad7051,0x986447,0xdbae89,0xf0c2a5,0xd89a7c][variant];
  const pants=hero?0x243044:[0x22213b,0x524651,0x343f65,0xa79b95,0x1e273d,0x5b3749][variant];
  c.card(0,.104,-.46,.415,.94,0,.61);
  b.loft([[.768,.217,-.146,.142,.053],[1.021,.224,-.158,.153,.047],[1.364,.285,-.22,.17,.063],[1.437,.213,-.18,.131,.062]],[pants,PAINT,PAINT]);
  b.box(0,.891,0,.451,.056,.331,DARK);
  b.box(0,1.164,-.173,.037,.439,.052,TRIM);
  b.box(0,1.419,-.029,.224,.24,.204,skin);
  if(hero){
    // A bright cropped bomber, navy back patch and a flash of reflective tape.
    b.box(0,1.169,.154,.37,.312,.045,DARK);
    b.face([-.115,1.249,.182],[.038,1.249,.182],[.122,1.104,.182],[-.032,1.104,.182],GOLD,Z);
    b.box(0,1.393,.114,.459,.137,.214,SHADE);
    b.box(0,1.447,.141,.398,.074,.192,PAINT);
  } else if(variant===1||variant===3) {
    b.box(0,1.147,.173,.386,.416,.166,pants);
    b.box(0,1.093,.268,.316,.21,.048,TRIM);
  }
  b.loft([[1.468,.13,-.184,.064,.047],[1.611,.187,-.228,.123,.051],[1.777,.193,-.225,.157,.072]],[skin,skin]);
  b.loft([[1.689,.191,-.244,.186,.05],[1.839,.222,-.236,.195,.074],[1.922,.164,-.204,.146,.059]],[hair,hair]);
  b.box(0,1.658,.124,.358,.217,.123,hair);
  if(hero){
    b.box(0,1.662,-.234,.368,.078,.035,INK);
    b.box(.071,1.683,-.258,.125,.016,.019,COOL);
    b.box(-.066,1.84,-.217,.201,.081,.082,hair);
  } else if(variant===0||variant===3) {
    b.box(0,1.774,-.21,.437,.054,.298,PAINT);
    b.box(0,1.844,-.031,.408,.164,.381,PAINT);
  } else if(variant===2||variant===4) {
    b.box(0,1.659,.198,.365,.346,.149,hair);
  }
  for(const sign of [-1,1]){
    if(!hero)b.box(.084*sign,1.637,-.227,.044,.049,.022,INK);
    b.pivot=[sign*.124,.842,0,4*sign];
    b.box(sign*.124,.536,0,.201,.667,.241,pants);
    b.box(sign*.124,.164,-.028,.207,.216,.289,DARK);
    b.box(sign*.124,.099,-.079,.215,.123,.355,hero?0xe4e6d9:SLATE);
    b.pivot=[sign*.314,1.341,0,3*sign];
    b.box(sign*.319,1.193,-.047,.181,.397,.263,PAINT);
    b.box(sign*.321,.938,-.111,.168,.211,.221,hero?DARK:SHADE);
    b.box(sign*.317,.814,-.151,.148,.167,.182,skin);
    if(hero)b.box(sign*.319,1.239,-.048,.186,.072,.27,DARK);
  }
  b.pivot=zero;
}

export function makePerson(hero=false,seed=0){
  const index=Math.abs(seed|0), variant=index%6;
  const {group,motion}=actor(hero?'hero':'ped:'+variant,(b,c)=>human(b,c,hero,variant),hero?0xffc416:shirts[(index*7+Math.floor(index/6))%shirts.length]);
  let phase=(index*2.394)%(2*Math.PI),lastTime;
  group.userData.update=(time,speed=0)=>{
    const dt=Math.min(.12,Math.max(0,time-(lastTime??time)));
    lastTime=time;
    speed=Math.abs(speed);
    phase=(phase+dt*(5.47+speed*1.65))%(2*Math.PI);
    const stride=Math.sin(phase)*Math.min(.947,speed*.225);
    motion.z=stride;
    motion.w=.049*Math.abs(stride)+.011*Math.sin(time*3+index);
  };
  return group;
}
