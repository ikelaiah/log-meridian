import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'

const bundle=async(entry,define={})=>(await build({
  entryPoints:[entry],define,bundle:true,write:false,format:'iife',target:'es2022'
})).outputFiles[0].text
const worker=await bundle('src/viewer-worker.ts')
const query=await bundle('src/query-worker.ts')
const viewer=await bundle('viewer/main.ts',{WORKER_CODE:JSON.stringify(worker),QUERY_CODE:JSON.stringify(query)})
const licenses=await Promise.all(['@js-temporal/polyfill','jsbi','re2js','xmlchars'].map(async name=>
  name+'\n'+await readFile('node_modules/'+name+'/LICENSE','utf8')))
licenses.push('saxes\n'+await readFile('LICENSE-saxes','utf8'))
licenses.unshift('Log Meridian\n'+await readFile('LICENSE','utf8'))
const {version}=JSON.parse(await readFile('package.json','utf8'))
if(!/^\d+\.\d+\.\d+(?:-rc\.[1-9]\d*)?$/.test(version))throw Error('Unsupported viewer version')
const html=(await readFile('viewer/shell.html','utf8'))
  .replaceAll('{{version}}',version)
  .replace('</head>',()=>'<!--\n'+licenses.join('\n')+'\n-->\n</head>')
const css=await readFile('viewer/style.css','utf8')
await writeFile('Log-Meridian.html',html.replace('/*styles*/',()=>css).replace('/*viewer*/',()=>viewer))
