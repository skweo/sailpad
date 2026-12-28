import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc=worker
const root=import.meta.env.DEV?'/node_modules/pdfjs-dist/':'/pdf-assets/'
export function readDocument(data:ArrayBuffer){
  return getDocument({data,cMapUrl:root+'cmaps/',cMapPacked:true,
    standardFontDataUrl:root+'standard_fonts/',wasmUrl:root+'wasm/',iccUrl:root+'iccs/',
    enableXfa:false})
}
export async function validateDocument(data:ArrayBuffer){
  const task=readDocument(data.slice(0))
  try{
    const doc=await task.promise
    await doc.getPage(1)
  }catch(e){
    throw Error(e instanceof Error&&e.name==='PasswordException'?'暂不支持加密 PDF':'无法读取此 PDF，请检查文件')
  }finally{await task.destroy()}
}
