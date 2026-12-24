import {spawn} from 'node:child_process'

export async function sampleMemory(browser,report,phase){
  let sampler,timer
  if(process.platform==='win32'){
    const cdp=await browser.newBrowserCDPSession()
    sampler=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      'while (($line=[Console]::ReadLine()) -ne $null){$p=Get-Process -Id ([int[]]($line.Split(","))) -ErrorAction SilentlyContinue; [Console]::WriteLine("$($p.Count),$(($p|Measure-Object PrivateMemorySize64 -Sum).Sum),$(($p|Measure-Object WorkingSet64 -Sum).Sum)") }'],{windowsHide:true})
    let pending=false
    sampler.stdout.on('data',s=>{
      const a=String(s).trim().split(',').map(Number)
      if(a.length===3)report.memory.push([Date.now(),phase(),...a])
      pending=false
    })
    timer=setInterval(async()=>{
      if(pending)return
      pending=true
      try{
        const info=await cdp.send('SystemInfo.getProcessInfo')
        if(sampler.stdin.writable)sampler.stdin.write(info.processInfo.map(p=>p.id).join(',')+'\n')
      }catch(e){if(browser.isConnected())report.errors.push(String(e))}
    },250)
  }
  return ()=>{
    clearInterval(timer)
    sampler?.stdin.end()
  }
}
