/*
 * Optional integration test for the bundled game.
 * Install Playwright and its Chromium browser, or point CHROMIUM_PATH to
 * a local Chromium. GAME_DIST may point at assets/ extracted from the APK.
 */
const {strict: assert} = require('node:assert')
const path = require('node:path')
const {chromium} = require('playwright')
const dir = process.env.GAME_DIST || path.join(__dirname,'../dist')
const origin = 'https://appassets.androidplatform.net'
const lite = process.argv.includes('--lite')

async function run(){
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH || undefined,
    args:lite?['--disable-webgl']:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']
  })
  try {
    const page = await browser.newPage({viewport:{width:840,height:390},isMobile:true,hasTouch:true})
    const errors = []
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',r=>{
      const url = new URL(r.request().url())
      if(url.origin!==origin){errors.push('Unexpected network request to '+url.origin);return r.abort()}
      return r.fulfill({path:path.join(dir,url.pathname)})
    })
    const tap=act=>page.locator('[data-act="'+act+'"]:visible').first().tap()
    await page.goto(origin+'/index.html')
    await page.waitForSelector('.home-wrap')
    const hasWebGL=await page.evaluate(()=>!!document.querySelector('#world').getContext('webgl2'))
    assert.equal(hasWebGL,!lite)
    await tap('garage')
    await tap('paint2')
    await tap('buy')
    await tap('back')
    await page.reload()
    await page.waitForSelector('.home-wrap')
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('midnight-relay:v1')).paint),2)
    await tap('campaign')
    await tap('start')
    const session=await page.context().newCDPSession(page)
    const point=async(sel,y)=>{
      const box=await page.locator(sel).boundingBox()
      return {x:box.x+box.width*.5,y:box.y+box.height*y}
    }
    const touch=(type,...points)=>session.send('Input.dispatchTouchEvent',{
      type,touchPoints:points.map((p,i)=>({...p,id:i+1}))
    })
    const stick=await point('#stick',.08),boost=await point('#boost',.5)
    await touch('touchStart',stick)
    await touch('touchStart',stick,boost)
    await page.waitForFunction(()=>document.querySelector('#tank').style.transform!=='scaleX(1)'&&document.querySelector('#task').textContent==='중앙 사거리')
    await touch('touchEnd',boost)
    await touch('touchEnd')
    await page.evaluate(()=>window.nativePause())
    await page.waitForSelector('.pause')
    assert.equal(await page.evaluate(()=>window.nativeBack()),true)
    await tap('map')
    await tap('resume')
    await tap('pause')
    await tap('home')
    await tap('free')
    await tap('orders')
    await tap('request0')
    await page.waitForFunction(()=>document.querySelector('#task').textContent.startsWith('승객 탑승'))
    await tap('orders')
    await tap('cancelOrder')
    await page.waitForFunction(()=>document.querySelector('#task').textContent==='자유 주행')
    assert.deepEqual(errors,[])
    console.log('Passed',lite?'Canvas 2D':'WebGL 2')
  } finally {
    await browser.close()
  }
}
run().catch(err=>{console.error(err);process.exitCode=1})
