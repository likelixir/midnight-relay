// Rebuild the offline menu background and car atlas from the live Three.js models.
// Run node bake/cars.mjs with Playwright and Chromium installed.
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const root = fileURLToPath(new URL('../', import.meta.url))
const target = new URL('../baked/', import.meta.url)
const width = 1600, height = 800
const bundle = await build({
  bundle:true, write:false, platform:'browser',
  stdin:{
    resolveDir:root,
    contents:`
      import * as T from 'three'
      import { View } from './src/view.js'
      import { makeCar } from './src/models.js'
      import { defaults, paints } from './src/jobs.js'
      window.bake = () => {
        const canvas = document.createElement('canvas')
        // Use the same alpha-enabled context for the title and transparent cars.
        const gl = canvas.getContext('webgl2', {alpha:true, antialias:true, preserveDrawingBuffer:true})
        if (!gl) throw Error('WebGL 2 unavailable')
        const view = new View(canvas)
        const renderer = view.renderer
        view.resize(2)
        view.draw({p:{x:0,z:0},save:defaults(),target:null},0,0,true)
        const cover = canvas.toDataURL('image/webp', .96)

        const types = ['comet','compact','taxi','van','turbo','police']
        const w = 128, h = 192
        const scene = new T.Scene()
        const camera = new T.OrthographicCamera(-2,2,3,-3,.01,30)
        camera.position.set(0,12,0)
        camera.up.set(0,0,-1)
        camera.lookAt(0,0,0)
        renderer.setPixelRatio(1)
        renderer.setSize(w*paints.length,h*types.length,false)
        renderer.setClearColor(0,0)
        renderer.autoClear = false
        renderer.clear()
        for (const [row,type] of types.entries()) {
          const car = makeCar(type)
          car.children[1].visible = false // Light cones and contact shadows are dynamic in Canvas mode.
          if(type==='police') car.children[0].material.uniforms.lights.value.set(0,.87,.87)
          scene.add(car)
          for (const [col,paint] of paints.entries()) {
            if(type!=='police') car.userData.setColor(paint)
            renderer.setViewport(col*w,(types.length-row-1)*h,w,h)
            renderer.render(scene,camera)
          }
          scene.remove(car)
          car.userData.dispose()
        }
        const cars = canvas.toDataURL('image/webp', .96)
        const check = document.createElement('canvas')
        check.width = canvas.width
        check.height = canvas.height
        const ctx = check.getContext('2d')
        ctx.drawImage(canvas,0,0)
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
        const alpha=(x,y)=>pixels[(x+y*canvas.width)*4+3]
        for(let y=0; y<canvas.height; y+=h) for(let x=0; x<canvas.width; x+=w) {
          if(alpha(x,y)!==0 || alpha(x+w/2,y+h/2)!==255) throw Error('Invalid atlas tile at '+x+', '+y)
        }
        renderer.dispose()
        return { cover, cars }
      }
    `
  }
})
const browser = await chromium.launch({
  headless:true,
  executablePath:process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']
})
try {
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  page.on('console',m=>{if(m.type()==='error') console.error(m.text())})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const images=await page.evaluate(()=>window.bake())
  await mkdir(target,{recursive:true})
  for (const [name,url] of Object.entries(images)) {
    if(!url.startsWith('data:image/webp;base64,')) throw Error('WebP encode failed')
    const bytes = Buffer.from(url.split(',')[1],'base64')
    await writeFile(new URL(name+'.webp',target),bytes)
    console.log(name+'.webp',bytes.length,'bytes')
  }
} finally {
  await browser.close()
}
