// Mirror the repository's hosted smoke test. No server or live connection.
// A fresh browser context is required for each independent run.
export async function offlineViewer(page,viewer,errors){
  const url='https://demo.invalid/log-meridian/'
  let loaded=false
  await page.route('**/*',route=>{
    if(!loaded&&route.request().url()===url){
      loaded=true
      return route.fulfill({path:viewer,contentType:'text/html'})
    }
    errors.push(route.request().url())
    return route.abort()
  })
  await page.goto(url)
}
