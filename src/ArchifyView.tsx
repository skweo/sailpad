import {useEffect,useMemo,useRef} from 'react'
import {archifyRoot,webPreview,type Diagram} from './archify'
import type {Jump} from './Navigation'
import reader from './archify-reader.js?raw'

// Exact theme initializer and viewer in tt-a1i/archify v3.5.0.
const initializer='TB3wNEGfAgLYzdYwe41Wv01egKTYQ7snvrrrDOkvZfw='
const viewer='gxrzf5Hi9EA7qWeOqXUx0p81klNkALJrw8yWjjTF2D8='
function source(html:string,web:boolean){
  const nonce=crypto.randomUUID().replaceAll('-','')
  const scripts=web?'':" 'sha256-"+initializer+"' 'sha256-"+viewer+"'"
  const csp="default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'"+scripts
  const head='<meta http-equiv="Content-Security-Policy" content="'+csp+'">'+
    '<meta name="referrer" content="no-referrer"><script '+(web?'data-web ':'')+'nonce="'+nonce+'">'+reader+'</script>'
  if(!web&&archifyRoot(html))return '<!doctype html>'+head+html
  if(web){
    const {root}=webPreview(html)
    const style='<style>html{scrollbar-width:thin} [data-sailpad-link]{cursor:pointer;color:LinkText;text-decoration:underline} :where(img,svg){max-width:100%}</style>'
    const container=root.querySelector('head')!
    container.insertAdjacentHTML('afterbegin',head+style)
    return '<!doctype html>'+root.outerHTML
  }
  throw Error('无法识别架构图')
}

export function HtmlView({diagram,theme,jump,follow,activate,drop,search,split,positions,id}:{
  diagram:Diagram,theme:string,jump?:Jump,follow:(href:string)=>void,activate:()=>void,drop:(files:File[])=>void
  search:()=>void,split:()=>void,positions:Map<string,number>,id:string
}){
  const frame=useRef<HTMLIFrameElement>(null)
  const web=diagram.kind==='web'
  const src=useMemo(()=>{
    try{return source(diagram.html,web)}catch{return null}
  },[diagram.html,web])
  function update(restore=false){
    frame.current?.contentWindow?.postMessage({
      type:'sailpad-view',theme,node:jump?.node,fragment:jump?.fragment,top:restore?positions.get(id):undefined
    },'*')
  }
  useEffect(()=>{update()},[web?undefined:theme,jump])
  useEffect(()=>{
    function receive(event:MessageEvent){
      if(!frame.current||event.source!==frame.current.contentWindow||event.origin!=='null')return
      const message=event.data
      if(web&&message?.type==='web-scroll'&&Number.isFinite(message.top))positions.set(id,message.top)
      if(message?.type==='archify-link'&&typeof message.href==='string')follow(message.href)
      if(message?.type==='archify-focus')activate()
      if(message?.type==='archify-search')search()
      if(message?.type==='archify-split')split()
      if(message?.type==='archify-drop'&&Array.isArray(message.files)&&message.files.every((f:unknown)=>f instanceof File))
        drop(message.files)
    }
    window.addEventListener('message',receive)
    return ()=>window.removeEventListener('message',receive)
  },[web,id,positions,follow,activate,drop,search,split])
  if(!src)return <div className="empty">无法预览此文件，可从「更多操作」导出原始 HTML</div>
  return <iframe className={'archify-view'+(web?' web-preview':'')} title={(web?'静态网页':'Archify')+' · '+diagram.name} ref={frame}
    sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={src} onLoad={()=>update(true)}/>
}
