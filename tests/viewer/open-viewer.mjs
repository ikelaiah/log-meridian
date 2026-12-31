import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

// The default suite exercises file delivery. Managed browsers may instead
// test the hosted UI against an offline, locally fulfilled document.
export const hosted=process.env.LM_TEST_ORIGIN==='offline-https'
export async function openViewer(page,errors){
  const path=resolve('Log-Meridian.html')
  const context=page.context()
  const url=hosted?'https://viewer.invalid/':pathToFileURL(path).href
  const allowed=r=>hosted&&r.url()===url&&r.method()==='GET'&&r.isNavigationRequest()&&r.frame()===page.mainFrame()
  context.on('request',r=>{
    if(/^https?:/.test(r.url())&&!allowed(r))errors.push(r.url())
  })
  if(hosted){
    await context.setOffline(true)
    await context.route(/^https?:/,route=>allowed(route.request())?
      route.fulfill({path,contentType:'text/html'}):route.abort())
  }
  await page.goto(url)
}
