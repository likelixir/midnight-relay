import { build } from 'esbuild'
import fs from 'node:fs/promises'
const deps='node_modules/'
await fs.mkdir('dist',{recursive:true})
await build({ entryPoints:['src/main.js'], bundle:true, target:['chrome90'], outfile:'dist/relay.js', minify:true, legalComments:'inline', define:{DEV:JSON.stringify(process.argv.includes('--dev'))} })
await fs.copyFile('src/index.html','dist/index.html')
await fs.copyFile('src/style.css','dist/style.css')
for (const [out, file] of Object.entries({
  'racing.woff2':'@fontsource/barlow-condensed/files/barlow-condensed-latin-900-italic.woff2',
  'square.woff2':'@fontsource/russo-one/files/russo-one-latin-400-normal.woff2',
  'kr.woff2':'@fontsource-variable/pretendard/files/pretendard-latin-wght-normal.woff2'
})) await fs.copyFile(deps+file,'dist/'+out)
let legal=''
for(const dep of ['three','@fontsource/barlow-condensed','@fontsource/russo-one','@fontsource-variable/pretendard']){
  legal+=dep+'\n'+await fs.readFile(deps+dep+'/LICENSE','utf8')+'\n\n'
}
await fs.writeFile('dist/licenses.txt',legal)
for(const image of ['cover','city','cars'])await fs.copyFile('baked/'+image+'.webp','dist/'+image+'.webp')
