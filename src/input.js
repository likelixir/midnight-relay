export function inputControls($,action,isActive,unlock){
  const held=new Map(),keys=new Set(),stick=$('stick'),knob=stick.querySelector('b')
  let pointer=null,dir=null
  const move=e=>{
    if(pointer!==e.pointerId)return
    const rect=stick.getBoundingClientRect()
    const x=(e.clientX-rect.left-rect.width*.5)/(rect.width*.34)
    const z=(e.clientY-rect.top-rect.height*.5)/(rect.height*.34)
    const len=Math.hypot(x,z)
    dir=len<.15?null:{x:x/Math.max(1,len),z:z/Math.max(1,len)}
    // Stick drift near a cardinal direction should keep the car in its lane.
    if(dir){
      if(Math.abs(x)<Math.abs(z)*.21)dir.x=0
      if(Math.abs(z)<Math.abs(x)*.21)dir.z=0
    }
    knob.style.transform='translate('+(dir?.x||0)*rect.width*.31+'px,'+(dir?.z||0)*rect.width*.31+'px)'
  }
  function resetStick(){
    pointer=null;dir=null;knob.style.transform=''
  }
  document.addEventListener('pointerdown',e=>{
    unlock()
    if(!isActive())return
    const b=e.target.closest('[data-hold]')
    if(b){
      b.setPointerCapture(e.pointerId);held.set(e.pointerId,b);b.classList.add('active')
    }else if(e.target.closest('#pad')&&pointer===null){
      pointer=e.pointerId;$('pad').setPointerCapture(pointer);move(e)
    }
  })
  document.addEventListener('pointermove',move)
  const up=e=>{
    if(e.pointerId===pointer)resetStick()
    if(held.has(e.pointerId)){
      const b=held.get(e.pointerId);held.delete(e.pointerId)
      if(![...held.values()].includes(b))b.classList.remove('active')
    }
  }
  for(const key of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(key,up)
  document.addEventListener('click',e=>{
    const button=e.target.closest('button[data-act]')
    if(button&&!button.disabled)action(button.dataset.act)
  })
  document.addEventListener('contextmenu',e=>e.preventDefault())
  document.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat)return
    unlock()
    const k=e.code
    if(k==='Escape'){action('back');return}
    if(k==='Enter' && !isActive()){
      if(document.activeElement?.tagName!=='BUTTON'){e.preventDefault();document.querySelector('#panel .go:not([disabled])')?.click()}
      return
    }
    if(!isActive())return
    e.preventDefault()
    const commands={KeyP:'pause',KeyR:'orders',KeyM:'map',KeyE:'enter',KeyH:'horn'}
    if(commands[k])action(commands[k])
    else keys.add(k)
  })
  document.addEventListener('keyup',e=>keys.delete(e.code))
  const pressed=(...codes)=>codes.some(c=>keys.has(c))
  const down=k=>{for(let b of held.values())if(b.dataset.hold===k)return true;return false}
  return {
    clear(){
      keys.clear();resetStick();for(const b of held.values())b.classList.remove('active')
      held.clear()
    },
    read(){
      return {stick:dir,steer:Number(pressed('KeyD','ArrowRight'))-Number(pressed('KeyA','ArrowLeft')),
        gas:Number(down('gas')||pressed('KeyW','ArrowUp')),brake:Number(down('brake')||pressed('KeyS','ArrowDown')),
        boost:down('boost')||pressed('ShiftLeft','ShiftRight'),hand:down('hand')||pressed('Space')}
    }
  }
}
