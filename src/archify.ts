import DOMPurify from 'dompurify'

export type DiagramNode={id:string,label:string,detail:string,level?:number}
// Older Archify imports have no kind. Keep the existing storage field for both formats.
export type Diagram={name:string,html:string,nodes:DiagramNode[],kind?:'web'|'archify'}

export function diagramName(href:string){
  try{
    const name=decodeURIComponent(href.split(/[?#]/)[0].replace(/^\.\//,''))
    return /^[^/\\:\x00-\x1f]+\.html?$/i.test(name)?name.toLowerCase():undefined
  }catch{return undefined}
}

export function archifyRoot(html:string){
  const template=document.createElement('template')
  template.innerHTML=html
  const root=template.content
  const generator=root.querySelector('meta[name="generator" i]')?.getAttribute('content')
  const svg=root.querySelector('.diagram-container > svg[viewBox]')
  if(root.querySelector('meta[http-equiv],base,iframe,object,embed,form')||
    !/^archify(?:\s|$)/i.test(generator||'')||!svg||!svg.querySelector('#archify-diagram-title,[data-node-id],text'))
    return
  return {root,svg}
}

const block='h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,figcaption,tr,dt,dd,summary,div,section,article,main,body'
const compact=(text:string)=>text.trim().replace(/\s+/g,' ')

// Always rebuild the inert preview from the original, even for restored projects.
// Never put any imported element into the application's own DOM.
export function webPreview(html:string){
  // Keep fragment targets whose names collide with DOM properties, without
  // restoring the conflicting ID to the preview document.
  const purifier=DOMPurify(window)
  const anchors=new WeakMap<Element,string>()
  purifier.addHook('uponSanitizeAttribute',(el,attr)=>{
    if(attr.attrName==='id'||attr.attrName==='name')anchors.set(el,attr.attrValue)
  })
  purifier.addHook('afterSanitizeAttributes',el=>{
    const anchor=anchors.get(el)
    if(anchor&&!el.hasAttribute('id')&&!el.hasAttribute('name'))el.setAttribute('data-sailpad-anchor',anchor)
  })
  const root=purifier.sanitize(html,{
    WHOLE_DOCUMENT:true,RETURN_DOM:true,
    USE_PROFILES:{html:true,svg:true,svgFilters:true,mathMl:true},
    FORBID_TAGS:['form','input','textarea','select','button','audio','video','source','track','template','canvas','noscript'],
    FORBID_ATTR:['autofocus','contenteditable','srcset','ping','download','target','formaction','nonce','data-sailpad-index','data-sailpad-link','data-sailpad-anchor']
  })
  if(!root?.querySelector('head')||!root.querySelector('body'))throw Error('无法解析此 HTML 文件')
  for(const a of root.querySelectorAll('a,area')){
    const link=a.getAttribute('href')||a.getAttribute('xlink:href')
    a.removeAttribute('href')
    a.removeAttribute('xlink:href')
    if(!link||(!link.startsWith('#')&&!diagramName(link)))continue
    a.setAttribute('data-sailpad-link',link)
    a.setAttribute('role','link')
    a.setAttribute('tabindex','0')
  }
  const body=root.querySelector('body')!
  const groups=new Map<Element,string[]>()
  const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT)
  let remaining=500_000
  while(remaining>0&&walker.nextNode()){
    const parent=walker.currentNode.parentElement!
    if(parent.closest('style,script,[hidden]'))continue
    const text=walker.currentNode.textContent!.slice(0,remaining)
    if(!text.trim())continue
    const target=parent.closest(block)||body
    if(!groups.has(target)){
      if(groups.size>=5000)break
      groups.set(target,[])
    }
    groups.get(target)!.push(text)
    remaining-=text.length
  }
  const nodes=Array.from(groups,([el,parts],i)=>{
    const id=String(i)
    el.setAttribute('data-sailpad-index',id)
    const level=/^H[1-6]$/.test(el.tagName)?Number(el.tagName[1]):undefined
    return {id,label:compact(parts.join('')),level,detail:''}
  })
  if(!nodes.length&&!body.querySelector('img,svg,math,hr'))throw Error('没有可预览的静态内容，请使用独立 HTML 文件')
  return {root,nodes}
}

export function parseDiagram(name:string,html:string):{title:string,diagram:Diagram}{
  if(!html.trim()||html.includes('\0'))throw Error('文件为空或不是有效的 UTF-8 网页')
  const archify=archifyRoot(html)
  const fallback=name.replace(/\.html?$/i,'')
  if(!archify){
    const {root,nodes}=webPreview(html)
    const title=compact(root.querySelector('title')?.textContent||'')||nodes.find(n=>n.level===1)?.label||fallback
    return {title,diagram:{name,html,nodes,kind:'web'}}
  }
  const {root,svg}=archify
  const title=compact(root.querySelector('title')?.textContent||'')||fallback
  const nodes=Array.from(svg.querySelectorAll('g[data-node-id]'),el=>({
    id:el.getAttribute('data-node-id')!,
    label:el.getAttribute('data-node-label')||el.querySelector('text')?.textContent||'',
    detail:['data-node-sublabel','data-node-detail'].map(key=>el.getAttribute(key)).filter(Boolean).join(' · ')
  })).filter(node=>node.id&&node.label)
  return {title,diagram:{name,html,nodes,kind:'archify'}}
}

export async function readDiagram(file:File){
  if(!/\.html?$/i.test(file.name))throw Error('请选择 .html 或 .htm 文件')
  if(file.size>16*1024*1024)throw Error('HTML 文件超过 16 MB')
  const bytes=await file.arrayBuffer()
  let html:string
  try{html=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)}
  catch{throw Error('请使用 UTF-8 编码的 HTML 文件')}
  return parseDiagram(file.name,html)
}
