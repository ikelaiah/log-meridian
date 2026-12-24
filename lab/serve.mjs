import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
export async function serve(){
  const server=createServer(async(req,res)=>{
    const path=req.url==='/'?'/index.html':req.url
    if(!['/index.html','/lab/lab.js','/dist/worker.js','/dist/engine.js'].includes(path))
      return res.writeHead(path==='/favicon.ico'?204:404).end()
    try{
      const data=await readFile('.'+path)
      res.writeHead(200,{'Content-Type':path.endsWith('js')?'text/javascript':'text/html','Content-Security-Policy':"default-src 'self'; connect-src 'none'; style-src 'unsafe-inline'"}).end(data)
    }catch{res.writeHead(404).end()}
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  return {server,url:'http://127.0.0.1:'+server.address().port}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href) console.log((await serve()).url)
