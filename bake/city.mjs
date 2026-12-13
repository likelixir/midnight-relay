// Run from the project with "node bake/city.mjs" to rebuild the Canvas map.
// Requires the normal game dependencies, Playwright, Chromium and Korean fonts.
// Set CHROMIUM_PATH if Chromium isn't installed in its usual location.
import {build} from 'esbuild'
import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

const require=createRequire(import.meta.url)
const {chromium}=require('playwright')
const root=fileURLToPath(new URL('../',import.meta.url))
const output=path.join(root,'baked')
const executablePath=process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)

const js=await build({
  stdin:{contents:`
    import * as THREE from 'three'
    import {createCity} from './src/city.js'
    window.cityModules={THREE,createCity}
  `,resolveDir:root,sourcefile:'bake-city.js'},
  bundle:true,write:false,platform:'browser',target:'chrome90'
})
const browser=await chromium.launch({headless:true,executablePath,args:[
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'
]})

try {
  const page=await browser.newPage()
  page.on('pageerror',e=>console.error(e))
  page.on('console',m=>{
    if(['log','error'].includes(m.type()))console.log(m.text())
  })
  await page.setContent('<!doctype html><html lang="ko"><meta charset="utf-8"></html>')
  await page.addScriptTag({content:js.outputFiles[0].text})
  const {webp,buildings}=await page.evaluate(async()=>{
    const {THREE:T,createCity}=window.cityModules
    const scene=new T.Scene()
    scene.fog=new T.Fog(0x263159,54,125)
    scene.add(new T.HemisphereLight(0xe0eaff,0x8a79bd,1.65))
    const sun=new T.DirectionalLight(0xffefd4,1.85)
    sun.position.set(-20,35,12)
    scene.add(sun)
    await document.fonts.ready
    const city=createCity(scene)
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,alpha:false})
    renderer.setClearColor(0x202e55)

    // 64 m tiles keep every texel within 46 m of the camera for the harbor shader.
    // Two samples per axis are averaged into each 8 px/m output tile.
    const count=8, size=4096, edge=256, scale=2
    const pixels=size/count, half=edge/count
    const result=document.createElement('canvas')
    result.width=result.height=size
    const ctx=result.getContext('2d',{alpha:false,willReadFrequently:true})
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='high'
    renderer.setSize(pixels*scale,pixels*scale,false)
    const cam=new T.OrthographicCamera(-half,half,half,-half,.19,195)
    cam.up.set(0,0,-1)
    for(let row=0;row<count;row++){
      for(let col=0;col<count;col++){
        const x=-edge+(2*col+1)*half,z=-edge+(2*row+1)*half
        cam.position.set(x,42,z)
        cam.lookAt(x,0,z)
        city.update(x,z,0)
        for(const obj of scene.children)obj.visible=true
        renderer.render(scene,cam)
        if(renderer.getContext().isContextLost())throw new Error('Lost WebGL context during bake')
        ctx.drawImage(renderer.domElement,col*pixels,row*pixels,pixels,pixels)
      }
      console.log('Rendered row '+(row+1)+' / '+count)
    }
    renderer.dispose()
    let webp
    for(let quality of [.965,.94,.915,.89,.86]){
      const uri=result.toDataURL('image/webp',quality)
      if(!uri.startsWith('data:image/webp;base64,'))throw new Error('WebP encoding unavailable')
      webp=uri.slice(uri.indexOf(',')+1)
      const bytes=Math.floor(webp.length*.75)
      console.log('WebP '+quality+' · '+(bytes/1048576).toFixed(2)+' MiB')
      if(bytes<3.45*1048576)break
    }
    // Verify full decode in Chromium before replacing either deliverable.
    const img=new Image()
    img.src='data:image/webp;base64,'+webp
    await img.decode()
    if(img.naturalWidth!==size || img.naturalHeight!==size)throw new Error('Wrong city map dimensions')
    return {webp,buildings:city.buildings}
  })
  await mkdir(output,{recursive:true})
  await writeFile(path.join(output,'city.webp'),Buffer.from(webp,'base64'))
  await writeFile(path.join(output,'buildings.json'),JSON.stringify(buildings)+'\n')
  console.log('Saved '+buildings.length+' colliders to baked/buildings.json')
} finally {
  await browser.close()
}
