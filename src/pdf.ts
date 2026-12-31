import {createStore,del,get,set} from 'idb-keyval'
import {validBoxes} from './knowledge'
import {invoke} from '@tauri-apps/api/core'

// Coordinates in ten-thousandths of each displayed page, independent of zoom.
export type Box=[page:number,x:number,y:number,width:number,height:number]
export type Excerpt={text:string,boxes:Box[]}
export type Pdf={name:string,hash:string,marks?:Excerpt[]}
export function validPdf(pdf:Pdf){
  return !!pdf&&typeof pdf.name==='string'&&typeof pdf.hash==='string'&&/^[a-f0-9]{64}$/.test(pdf.hash)&&
    (pdf.marks===undefined||Array.isArray(pdf.marks)&&pdf.marks.every(m=>m&&typeof m.text==='string'&&validBoxes(m.boxes)))
}
const db=createStore('sailpad-pdf','files')
export async function savePdf(data:ArrayBuffer,path?:string){
  if(path&&'__TAURI_INTERNALS__' in window)
    return invoke<string>('put_pdf',data,{headers:{'x-project':encodeURIComponent(path)}})
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
  await set(hash,data,db)
  return hash
}
export async function loadPdf(hash:string,path?:string){
  if(path&&'__TAURI_INTERNALS__' in window)
    return invoke<ArrayBuffer>('get_pdf',{path,hash})
  const data=await get<ArrayBuffer>(hash,db)
  if(!data)throw Error('PDF 文件缺失，请重新导入原文件')
  return data
}
export async function removePdf(hash:string,path?:string){
  if(path&&typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window){
    await invoke('remove_pdf',{path,hash})
    return
  }
  await del(hash,db)
}
export async function exportPdf(pdf:Pdf,path?:string){
  const url=URL.createObjectURL(new Blob([await loadPdf(pdf.hash,path)],{type:'application/pdf'}))
  const a=document.createElement('a')
  a.href=url
  a.download=pdf.name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
