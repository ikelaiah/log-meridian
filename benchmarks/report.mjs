import {mkdir,writeFile} from 'node:fs/promises'

// Keep local runs separate from the published measurements in results/.
export async function writeReport(report,name,override){
  const directory=new URL('./local/',import.meta.url)
  if(!override)await mkdir(directory,{recursive:true})
  await writeFile(override||new URL(name,directory),JSON.stringify(report,null,2))
}
