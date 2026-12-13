// Midnight Relay • local, deterministic traffic simulation. The grid uses north
// (-Z) as heading zero. All distances are metres, all times are seconds.
const STEP = 54, STOP = 11.6, LANE = 3.15, CORNER = 8.6;
const ROAD = STEP - 2 * STOP, LEAD = STOP - CORNER, HALF_PI = Math.PI / 2;
const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
const FLEET = ['compact','van','compact','taxi','turbo','compact','comet','van','taxi','compact'];
const PAINT = [0xe9f1ff,0x29d4c8,0xfd6067,0xb5c3d6,0x7589ef,0xaf8df8,0x32b7ef,0xf7eee0,0xcd4c8b,0x86bfa4,0x687caa];
const limit = (x, lo, hi) => Math.min(hi, Math.max(lo,x));
const sq = x => x*x;
const valid = (x,z,q) => Math.abs(x+STEP*DX[q]) <= 216 && Math.abs(z+STEP*DZ[q]) <= 216;

// Each trip starts at the exit of the previous junction. s = 0 at the stop
// line. Commit to one lane there, then follow its exact circular arc through
// the intersection, even when accelerating or recovering after an impact.
function route(c, x, z, q, s, roll) {
  c.gx = x; c.gz = z; c.q = q; c.s = s;
  let turn = roll < .17 ? -1 : roll < .46 ? 1 : 0;
  if (!valid(x,z,(q+turn)&3)) {
    turn = valid(x,z,q) ? 0 : (roll < .5 ? -1 : 1);
    if (!valid(x,z,(q+turn)&3)) turn = -turn;
  }
  c.turn = turn;
  c.out = (q + turn) & 3;
  c.nextX = x + STEP * DX[c.out]; c.nextZ = z + STEP * DZ[c.out];
  c.radius = CORNER - turn*LANE;
  c.arc = turn ? HALF_PI * c.radius : 2 * CORNER;
  c.end = 2 * LEAD + c.arc;
  c.phase = (x/STEP*2.1 + z/STEP*3.8 + (q&1)*6 + 60) % 12;
}

function place(c) {
  let q = c.q, d = c.s - STOP, dx = DX[q], dz = DZ[q];
  let x, z, a = q * HALF_PI;
  if (!c.turn || c.s <= LEAD) {
    x = c.gx + d*dx - LANE*dz; z = c.gz + d*dz + LANE*dx;
  } else if (c.s >= LEAD + c.arc) {
    a += HALF_PI * c.turn;
    dx = DX[c.out]; dz = DZ[c.out];
    d = STOP + c.s - c.end;
    x = c.gx + d*dx - LANE*dz; z = c.gz + d*dz + LANE*dx;
  } else {
    a += c.turn * (c.s - LEAD) / c.radius;
    const cx = c.gx - CORNER*(dx + c.turn*dz);
    const cz = c.gz - CORNER*(dz - c.turn*dx);
    dx = Math.sin(a); dz = -Math.cos(a);
    x = cx + c.turn*c.radius*dz; z = cz - c.turn*c.radius*dx;
  }
  c.x = x - dz*c.shift; c.z = z + dx*c.shift;
  c.dx = dx; c.dz = dz;
  c.a = a + Math.atan2(c.side, Math.max(c.speed, 2));
}

function driver(c, cars, now, player, parked, dt) {
  let target = c.cruise;
  // Staggered green waves, extra all-red clearance, and an occupancy check
  // for slow, turning, or disabled vehicles still crossing on the last green.
  let stop = c.s < 0 && (now + c.phase) % 12 > 5.2;
  const turningSpeed = c.turn > 0 ? 6.5 : 8.2;
  if (c.turn && c.s < LEAD + c.arc)
    target = Math.min(target, Math.sqrt(sq(turningSpeed) + 14*Math.max(0, LEAD-c.s)));
  let gap = Infinity, leaderSpeed = 0;
  for (const b of cars) {
    if (b === c) continue;
    if (b.gx === c.gx && b.gz === c.gz) {
      if (c.s < 0 && b.s >= 0) {
        const opposed = ((b.q - c.q) & 3) === 2;
        if (b.q === c.q ? b.s < 9 : (!opposed || b.turn < 0 || c.turn < 0)) stop = true;
      }
      if (b.q === c.q && b.s > c.s && b.s - c.s < gap) {
        gap = b.s - c.s; leaderSpeed = b.speed;
      }
    } else if (b.gx === c.nextX && b.gz === c.nextZ && b.q === c.out) {
      const downstream = ROAD + b.s;
      if (c.s < 0 && downstream < 7 && b.speed < 3) stop = true;
      const distance = c.end - c.s + downstream;
      if (distance < gap) { gap = distance; leaderSpeed = b.speed; }
    }
  }
  if (gap < 28) {
    // Time headway plus braking distance. Don't creep into a stopped queue.
    target = Math.min(target, Math.max(0, leaderSpeed+(gap-6.2-leaderSpeed*.75)*1.15),
                      Math.sqrt(sq(leaderSpeed)+16*Math.max(0,gap-6)));
  }
  if (stop) target = Math.min(target, Math.sqrt(15*Math.max(0,-c.s-.05)));
  let shift = 0, nearest = 22;
  // Standard curbside parking has enough clearance to pass. A vehicle left
  // in a travel lane, or the player on foot, calls for a smooth detour.
  for (let i=-1; i<parked.length; ++i) {
    const b = i<0 ? player : parked[i];
    const x = b.x-c.x, z = b.z-c.z;
    if (Math.abs(x)>23 || Math.abs(z)>23) continue;
    const ahead = x*c.dx + z*c.dz;
    if (ahead < -4.6 || ahead > nearest) continue;
    const side = z*c.dx - x*c.dz + c.shift;
    const clearance = b.onFoot ? 1.85 : 2.95;
    if (Math.abs(side) >= clearance) continue;
    const forward = i < 0 ? b.vx*c.dx + b.vz*c.dz : 0;
    const crossing = i < 0 ? Math.abs(b.vz*c.dx - b.vx*c.dz) : 0;
    if (i<0 && forward>1.2 && crossing<3 && !b.onFoot) {
      if (ahead>0) target = Math.min(target, Math.max(0,forward+(ahead-6-forward*.65)));
    } else if (crossing>3 && ahead>0) {
      target = Math.min(target, Math.max(0,(ahead-4)*1.15));
    } else {
      nearest = ahead;
      const aim = side > .3 && forward >= -1 ? side-clearance : side+clearance;
      shift = limit(aim,-3,3.15) * limit((22-ahead)/10,0,1);
      if (ahead > 0 && Math.abs(side-c.shift)<clearance-.3) {
        target = Math.min(target, Math.max(2.3,(ahead-3)*.78));
      }
    }
  }
  const oldSpeed = c.speed;
  if (c.stun>0) {
    c.stun = Math.max(0, c.stun-dt);
    c.speed = c.side = 0;
  } else {
    c.speed = Math.min(oldSpeed+dt*4.8, Math.max(target, oldSpeed-dt*12));
    if (stop) c.speed = Math.min(c.speed, Math.max(0,-c.s-.05)/dt);
    if (gap < 8) c.speed = Math.min(c.speed, Math.max(0,gap-5.6)/dt);
    const lateral = limit((shift-c.shift)*3.5,-3,3) * Math.min(1,c.speed/2.5);
    c.side += (lateral-c.side)*Math.min(1,dt*9);
    c.shift += c.side*dt;
  }
  c.braking = c.speed < oldSpeed - .015 || c.speed < .6;
  c.s += c.speed*dt;
}

// Sidewalks are two-way loops around a block. Rounding the corners keeps the
// walking animation continuous and retains a clear, separate path both ways.
function walk(p) {
  const q = Math.floor(p.u / p.len);
  const d = p.u - q*p.len, r = .55, h = p.len/2 - r;
  let x = p.bx + (d-h)*DX[q] + (h+r)*DZ[q];
  let z = p.bz + (d-h)*DZ[q] - (h+r)*DX[q];
  let a = q * HALF_PI;
  if (d>2*h) {
    const f = (d-2*h) / (2*r);
    a += HALF_PI*f;
    x = p.bx + h*(DX[q]+DZ[q]) + r*(-Math.cos(a));
    z = p.bz + h*(DZ[q]-DX[q]) - r*Math.sin(a);
  }
  p.x = x; p.z = z;
  p.a = a + (p.sign<0 ? Math.PI : 0);
}

function pedestrian(p, dt, player, speed, other) {
  const x = player.x - p.x, z = player.z - p.z;
  const d2 = x*x + z*z;
  if (p.flee>0) p.flee = Math.max(0,p.flee-dt);
  if (d2 < 225) {
    const t = limit(-(x*player.vx + z*player.vz) / (speed*speed+.01),0,.85);
    const sx = x+t*player.vx, sz = z+t*player.vz;
    if (sx*sx+sz*sz < (player.onFoot ? 2.25 : 9)) {
      if (p.flee<=0 && sx*Math.sin(p.a)-sz*Math.cos(p.a)>0) p.sign *= -1;
      p.flee = 1.6;
    }
  }
  if (p.flee<=0) p.sign = p.direction;
  let target = p.flee>0 ? 4.5 : p.pace;
  // At most two walkers share the same side of the same loop.
  if (other && other.sign===p.sign) {
    const gap = ((other.u-p.u)*p.sign+4*p.len)%(4*p.len);
    if (gap<2.8) target = Math.min(target, Math.max(0,other.speed+(gap-1.4)*2));
  }
  p.speed += (target-p.speed) * Math.min(1,dt*7);
  p.u += p.sign*p.speed*dt;
  if (p.u >= 4*p.len) p.u -= 4*p.len;
  if (p.u < 0) p.u += 4*p.len;
  walk(p);
}

export class Traffic {
  constructor(start={x:3.6,z:16,a:0}) {
    this.state = 311705;
    this.cars = [];
    this.people = [];
    this.intro = start.x===3.6 && start.z===16;
    this.origin = {x:start.x, z:start.z, dx:Math.sin(start.a||0), dz:-Math.cos(start.a||0)};
    this.grace = 4;
    // An open northbound lane and traffic in both directions on the first
    // cross street, with staggered arrivals to keep the opening leg playable.
    const first = [
      [-3.15,7,2], [27,-3.15,3], [-29,3.15,1], [3.15,35,0],
      [-3.15,31,2], [-3.15,-30,2], [57.15,18,0], [-50.85,29,0]
    ];
    for (let i=0; i<36; i++) {
      const type = FLEET[(i+3)%FLEET.length];
      const c = {
        type, color:type==='taxi' ? 0xff9127 : PAINT[(i*7+1)%PAINT.length],
        cruise: (type==='van' ? 8.5 : 9.4) + this.random()*3.6,
        shift:0, side:0, stun:0, braking:false, vx:0, vz:0
      };
      if (this.intro && i<first.length) {
        const [x,z,q] = first[i];
        const gx = Math.round(x/STEP)*STEP, gz = Math.round(z/STEP)*STEP;
        const along = DX[q]*(x-gx) + DZ[q]*(z-gz);
        const add = along > 0 ? STEP : 0;
        route(c,gx+DX[q]*add,gz+DZ[q]*add,q,STOP+along-add,1);
        c.speed = c.cruise*.8;
        place(c);
        c.vx=c.dx*c.speed; c.vz=c.dz*c.speed;
      } else this.spawnCar(c,start,true);
      this.cars.push(c);
    }
    for (let i=0;i<42;i++) {
      const direction = i%24 < 12 ? 1 : -1;
      const p = {seed:i, pace:1.12+this.random()*.82, direction,
                 len:2*(27 - (direction>0 ? 9.54 : 8.72))};
      this.spawnPerson(p,limit(Math.round(start.x/STEP)-2,-4,0),limit(Math.floor(start.z/STEP)-1,-4,1));
      this.people.push(p);
    }
  }

  random() {
    this.state = (Math.imul(this.state,1664525)+1013904223)>>>0;
    return this.state / 4294967296;
  }

  spawnCar(c, player, initial) {
    // Choose from nearby road segments with a bias toward incoming traffic.
    // A moving player can cross a full block in just over a second.
    const cx = limit(player.x + (player.vx||0)*.35,-153,153);
    const cz = limit(player.z + (player.vz||0)*.35,-162,162);
    let best = -Infinity, gx = 0, gz = 0, heading = 0, progress = 0;
    for (let k=0;k<(initial?80:40);k++) {
      const q = Math.floor(this.random()*4);
      const x = limit(Math.round((cx+(this.random()-.5)*174)/STEP + DX[q]*.5),-4,4)*STEP;
      const z = limit(Math.round((cz+(this.random()-.5)*132)/STEP + DZ[q]*.5),-4,4)*STEP;
      if (!valid(x,z,(q+2)&3)) continue;
      const s = -3-this.random()*(ROAD-6), d = s-STOP;
      const px = x+d*DX[q]-LANE*DZ[q], pz = z+d*DZ[q]+LANE*DX[q];
      const rx = px-player.x, rz = pz-player.z;
      if (!initial && Math.abs(rx)<70 && Math.abs(rz)<49) continue;
      if (initial && this.intro && Math.abs(px)<43 && pz>-48 && pz<44) continue;
      if (this.grace>0) {
        const o = this.origin, ax = px-o.x, az = pz-o.z;
        const ahead = ax*o.dx + az*o.dz, side = ax*o.dz - az*o.dx;
        if (ax*ax+az*az<81 || (ahead>-10 && ahead<75 && Math.abs(side)<4.2)) continue;
        if (ahead>0 && ahead<40 && Math.abs(side)<34 && DX[q]*o.dx+DZ[q]*o.dz>-.5) continue;
      }
      let separation=24;
      for (const other of this.cars) {
        if (c===other) continue;
        if (other.gx === x && other.gz === z && other.q === q)
          separation=Math.min(separation,Math.abs(other.s-s));
        else if (sq(other.x-px)+sq(other.z-pz)<40) separation=Math.min(separation,6);
      }
      if (separation<6.4) continue;
      const distance = Math.max(Math.abs(px-cx), Math.abs(pz-cz)*1.28);
      const score = .85*separation - distance*.16 - .045*(rx*DX[q]+rz*DZ[q]) + this.random()*8;
      if (score>best) {
        best=score; gx=x; gz=z; heading=q; progress=s;
        if (separation>21 && distance<87 && (rx*DX[q]+rz*DZ[q])<0) break;
      }
    }
    if (best === -Infinity) return;
    const o = this.origin;
    let roll = this.random();
    if (this.grace>0 && roll<.17 && DX[heading]*o.dx + DZ[heading]*o.dz<-.5 &&
        Math.abs(gx-o.x)<46 && Math.abs(gz-o.z)<46) roll = 1;
    route(c,gx,gz,heading,progress,roll);
    c.shift = c.side = c.stun = 0;
    c.speed = Math.min(c.cruise, Math.sqrt(-progress*14));
    c.braking = false;
    place(c);
    c.vx=c.dx*c.speed; c.vz=c.dz*c.speed;
  }

  // Twelve blocks in a sliding window, three or four walkers per block.
  // Wrap each loop on its own axis only after it has left the camera view.
  spawnPerson(p, left, top) {
    const i = p.seed;
    const bx = left + (i%4-left+4)%4;
    const bz = top + (Math.floor(i/4)%3-top+3)%3;
    if (p.bx===(bx+.5)*STEP && p.bz===(bz+.5)*STEP) return;
    p.bx = (bx+.5)*STEP; p.bz = (bz+.5)*STEP;
    p.sign = p.direction;
    p.speed = p.pace; p.flee=0;
    const partner = this.people[i-24];
    p.u = partner ? (partner.u+p.len*(1+this.random()*2))%(4*p.len) : this.random()*4*p.len;
    walk(p);
  }

  update(dt, time, player, parked=[]) {
    if (dt<=0) return;
    this.grace -= dt;
    const speed = Math.hypot(player.vx,player.vz);
    const cx = limit(player.x+player.vx*.35,-153,153);
    const cz = limit(player.z+player.vz*.35,-162,162);
    for (const c of this.cars) {
      if ((Math.abs(c.x-cx)>93 || Math.abs(c.z-cz)>68) &&
          (Math.abs(c.x-player.x)>73 || Math.abs(c.z-player.z)>54)) {
        this.spawnCar(c,player,false);
        continue;
      }
      const x = c.x, z = c.z;
      driver(c,this.cars,time,player,parked,dt);
      if (c.s>=c.end) route(c,c.nextX,c.nextZ,c.out,c.s-c.end-ROAD,this.random());
      place(c);
      c.vx = (c.x-x)/dt; c.vz = (c.z-z)/dt;
    }
    const left = limit(Math.round(player.x/STEP)-2,-4,0);
    const top = limit(Math.floor(player.z/STEP)-1,-4,1);
    for (const p of this.people) {
      this.spawnPerson(p,left,top);
      const other = this.people[p.seed<24 ? p.seed+24 : p.seed-24];
      pedestrian(p,dt,player,speed,other);
    }
  }
}
