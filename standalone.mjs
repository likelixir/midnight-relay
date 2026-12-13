// Portable HTML companion. Run after "npm run build".
import fs from 'node:fs/promises'
import {build} from 'esbuild'
const read=name=>fs.readFile('dist/'+name,'utf8')
const url=async(name,mime)=>'data:'+mime+';base64,'+(await fs.readFile('dist/'+name)).toString('base64')
const atlas={}
for(const name of ['cover','cars','city'])atlas[name]=await url(name+'.webp','image/webp')
let css=await read('style.css')
for(const name of ['racing.woff2','square.woff2','kr.woff2'])css=css.replace('url('+name+')','url('+await url(name,'font/woff2')+')')
const inline={
  name:'inline-webp',
  setup(build){
    build.onLoad({filter:/lite\.js$/}, async args=>{
      const source=await fs.readFile(args.path,'utf8')
      const contents=source.replace("load(name+'.webp')",()=> 'load('+JSON.stringify(atlas)+'[name])')
      if(source===contents)throw Error('Update lite asset embedding')
      return {contents,loader:'js'}
    })
  }
}
const script=(await build({entryPoints:['src/main.js'],bundle:true,write:false,minify:true,legalComments:'inline',target:'chrome90',define:{DEV:'false'},plugins:[inline]})).outputFiles[0].text
const credits=await read('licenses.txt')
const html=(await read('index.html'))
  .replace(/<link rel="preload".*?>/,'')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('<script src="relay.js"></script>',()=>'<script type="text/plain" id="licenses">'+credits+'</script><script>'+script+'</script>')
await fs.writeFile(process.argv[2]||'MidnightRelay.html',html)
