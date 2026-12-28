import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {AlignLeft,ArrowDown,ArrowUp,ChevronsLeftRight,Copy,Highlighter,Link2,Minus,Plus,Quote,Search,Trash2,X} from 'lucide-react'
import {readDocument} from './pdfDocument'
import {EventBus,PDFViewer,PDFLinkService,PDFFindController} from 'pdfjs-dist/web/pdf_viewer.mjs'
import 'pdfjs-dist/web/pdf_viewer.css'
import './pdf.css'
import {loadPdf,type Pdf,type Box,type Excerpt} from './pdf'
import {mergePdfLines} from './pdfLines'
import {validBoxes,type Page} from './knowledge'
import type {Jump,Go} from './Navigation'
import type {Note} from './storage'
import {titleOf} from './base/model'

type Props={id:string,pdf:Pdf,path?:string,jump?:Jump,pages:Page[],focused:boolean,target?:Note,
  save:(next:Pdf)=>void,cite:(e:Excerpt)=>boolean,follow:Go}
type Item={title:string,dest:string|any[]|null,items:Item[]}
type Choice=Excerpt & {x:number,y:number}
type Reader={view:PDFViewer,bus:EventBus,links:PDFLinkService}
type Panel='目录'|'高亮'|'反向链接'|'搜索'
const key=(id:string)=>'sailpad.pdf.'+id
function getPosition(id:string){
  try{return JSON.parse(localStorage.getItem(key(id))||'{}')||{}}catch{return {}}
}
function selectText(host:HTMLElement):Choice|undefined{
  const sel=window.getSelection()
  if(!sel?.rangeCount||sel.isCollapsed)return
  const range=sel.getRangeAt(0)
  if(!host.contains(range.commonAncestorContainer))return
  const text=sel.toString().trim()
  if(!text)return
  const rect=host.getBoundingClientRect(),boxes:Box[]=[]
  let first:DOMRect|undefined
  // Restrict geometry to text nodes. A cross-page DOM range also includes entire canvas wrappers.
  for(const layer of host.querySelectorAll('.textLayer')){
    if(!range.intersectsNode(layer))continue
    const page=layer.closest<HTMLElement>('.page')!
    const bounds=page.getBoundingClientRect()
    const norm=(v:number)=>Math.max(0,Math.min(10000,Math.round(10000*v)))
    const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT)
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      if(!range.intersectsNode(n))continue
      const part=document.createRange()
      part.setStart(n,n===range.startContainer?range.startOffset:0)
      part.setEnd(n,n===range.endContainer?range.endOffset:n.textContent!.length)
      for(const r of part.getClientRects()){
        if(!r.width||!r.height)continue
        const x=norm((r.left-bounds.left)/bounds.width),y=norm((r.top-bounds.top)/bounds.height)
        const w=norm((r.right-bounds.left)/bounds.width)-x,h=norm((r.bottom-bounds.top)/bounds.height)-y
        if(w<1||h<1)continue
        first??=r
        boxes.push([Number(page.dataset.pageNumber),x,y,w,h])
      }
    }
  }
  if(!first||!validBoxes(boxes))return
  return {boxes,text,x:Math.max(6,Math.min(rect.width-239,first.left-rect.left)),
    y:Math.max(5,Math.min(rect.height-44,first.top-rect.top>48?first.top-rect.top-45:first.bottom-rect.top+7))}
}

function paint(view:PDFViewer,marks:Excerpt[],source?:Box[]){
  view.viewer!.querySelectorAll('.pdf-ink').forEach((el:Element)=>el.remove())
  const layers=new Map<number,HTMLElement>()
  function draw(boxes:Box[],kind:string){
    for(const [page,x,y,w,h] of mergePdfLines(boxes)){
      if(page>view.pagesCount)continue
      let layer=layers.get(page)
      if(!layer){
        layer=document.createElement('div')
        layer.className='pdf-ink'
        layer.setAttribute('aria-hidden','true')
        layers.set(page,layer)
      }
      const mark=document.createElement('i')
      mark.className=kind
      Object.assign(mark.style,{left:x/100+'%',top:y/100+'%',width:w/100+'%',height:h/100+'%'})
      layer.append(mark)
    }
  }
  // Apply opacity once per page so the active source replaces any yellow underneath.
  for(const m of marks)draw(m.boxes,'pdf-mark')
  if(source)draw(source,'pdf-source')
  for(const [page,layer] of layers)view.getPageView(page-1)?.div.append(layer)
}

export default function PdfView({id,pdf,path,jump,pages,target,save,cite,follow,focused}:Props){
  const host=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null)
  const [reader,ready]=useState<Reader>()
  const [panel,show]=useState<Panel>()
  const [page,setPage]=useState(1),[scale,zoom]=useState(1)
  const [outline,tree]=useState<Item[]>([])
  const [choice,pick]=useState<Choice>()
  const [matches,count]=useState(''),[error,fail]=useState('')
  const [location,reveal]=useState<Box[]>()
  const [rendered,refresh]=useState(0)
  const [query,type]=useState('')
  const marks=pdf.marks||[]
  const links=pages.flatMap(p=>p.parts.filter(b=>b.links.includes(id)).map(b=>({p,b})))
  useLayoutEffect(()=>{
    const container=host.current!
    const controller=new AbortController()
    const {signal}=controller
    const onSelectionChange=()=>{if(window.getSelection()?.isCollapsed)pick(undefined)}
    document.addEventListener('selectionchange',onSelectionChange,{signal})
    const bus=new EventBus()
    const links=new PDFLinkService({eventBus:bus})
    links.externalLinkEnabled=false
    const finder=new PDFFindController({eventBus:bus,linkService:links})
    const options={container,eventBus:bus,linkService:links,findController:finder,abortSignal:signal,
      removePageBorders:true,annotationEditorMode:-1,annotationMode:1,enableAutoLinking:false,maxCanvasPixels:12000000}
    const view=new PDFViewer(options)
    links.setViewer(view)
    let task:ReturnType<typeof readDocument>|undefined
    let timer=0,loaded=false
    function remember(){
      if(!loaded||!container.clientWidth)return
      const p=view.currentPageNumber,el=view.getPageView(p-1)?.div
      if(!el?.offsetHeight)return
      const offset=(container.getBoundingClientRect().top-el.getBoundingClientRect().top)/el.offsetHeight
      try{localStorage.setItem(key(id),JSON.stringify({p,offset,scale:view.currentScaleValue}))}catch{}
    }
    function scroll(){
      pick(undefined)
      clearTimeout(timer)
      timer=window.setTimeout(remember,180)
    }
    container.addEventListener('scroll',scroll,{signal})
    window.addEventListener('pagehide',remember,{signal})
    const resize=new ResizeObserver(()=>{
      if(loaded&&container.clientWidth&&view.currentScaleValue==='page-width')view.currentScaleValue='page-width'
    })
    resize.observe(container)
    bus.on('pagechanging',({pageNumber}:{pageNumber:number})=>setPage(pageNumber))
    bus.on('scalechanging',({scale}:{scale:number})=>zoom(scale))
    bus.on('pagerendered',()=>refresh(n=>n+1))
    const totals=({matchesCount:m}:{matchesCount:{current:number,total:number}})=>count(m.current+' / '+m.total)
    bus.on('updatefindmatchescount',totals)
    bus.on('updatefindcontrolstate',totals)
    bus.on('pagesinit',()=>{
      const pos=getPosition(id)
      view.currentScaleValue=pos.scale==='page-width'||Number(pos.scale)>=0.1&&Number(pos.scale)<=5?pos.scale:'page-width'
      void view.pagesPromise.then(()=>{
        if(signal.aborted)return
        if(pos.p>=1&&pos.p<=view.pagesCount){
          view.currentPageNumber=pos.p
          const el=view.getPageView(pos.p-1).div
          container.scrollTop+=el.getBoundingClientRect().top-container.getBoundingClientRect().top+(pos.offset||0)*el.offsetHeight
        }
        loaded=true
        ready({view,bus,links})
      })
    })
    async function start(){
      const data=await loadPdf(pdf.hash,path)
      if(signal.aborted)return
      task=readDocument(data)
      const doc=await task.promise
      if(signal.aborted)return
      links.setDocument(doc)
      view.setDocument(doc)
      void doc.getOutline().then(items=>{if(!signal.aborted)tree(items||[])}).catch(()=>{})
    }
    ready(undefined)
    fail('')
    void start().catch(e=>{if(!signal.aborted)fail(e instanceof Error?e.message:String(e))})
    return ()=>{
      clearTimeout(timer)
      remember()
      resize.disconnect()
      controller.abort()
      view.setDocument(null)
      void task?.destroy()
    }
  },[id,path,pdf.hash])
  useEffect(()=>{
    if(!reader||!jump?.pdf)return
    reveal([...jump.pdf])
  },[reader,jump])
  useLayoutEffect(()=>{
    if(!reader||!location?.length)return
    const [p,x,y,w]=location[0]
    const {view}=reader
    if(p>view.pagesCount)return
    const container=host.current!
    view.currentPageNumber=p
    const r=view.getPageView(p-1).div.getBoundingClientRect(),bounds=container.getBoundingClientRect()
    container.scrollBy({top:r.top-bounds.top+r.height*y/10000-bounds.height*.35,
      left:r.left-bounds.left+r.width*(x+w/2)/10000-bounds.width/2})
    const timer=setTimeout(()=>reveal(undefined),4200)
    return ()=>clearTimeout(timer)
  },[reader,location])
  useLayoutEffect(()=>{
    if(!reader)return
    paint(reader.view,pdf.marks||[],location)
  },[reader,rendered,pdf.marks,location])
  useEffect(()=>{
    if(!focused)return
    function keys(e:KeyboardEvent){
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){
        e.preventDefault()
        show('搜索')
        input.current?.select()
      }else if(e.key==='Escape'){show(undefined);pick(undefined)}
    }
    document.addEventListener('keydown',keys)
    return ()=>document.removeEventListener('keydown',keys)
  },[focused])
  function find(again=false,back=false){
    reader?.bus.dispatch('find',{source:host.current,type:again?'again':'',query,caseSensitive:false,
      entireWord:false,highlightAll:true,findPrevious:back,matchDiacritics:false})
  }
  useEffect(()=>{
    if(panel==='搜索'&&query)find()
    else{reader?.bus.dispatch('findbarclose',{source:host.current});count('')}
  },[reader,panel,query])
  function close(){window.getSelection()?.removeAllRanges();pick(undefined)}
  function toggle(mode:Panel){show(panel===mode?undefined:mode);pick(undefined)}
  function fit(step:number){
    if(reader)reader.view.currentScaleValue=step?String(Math.min(5,Math.max(.1,scale*(step>0?1.2:1/1.2)))):'page-width'
  }
  function jumpTo(n:number){
    if(reader&&Number.isInteger(n))reader.view.currentPageNumber=Math.max(1,Math.min(reader.view.pagesCount,n))
  }
  function list(items:Item[],depth=0):React.ReactNode{
    return items.map((item,i)=><div key={i}>
      <button style={{paddingLeft:10+depth*12}} onClick={()=>{
        if(item.dest)void reader?.links.goToDestination(item.dest)
        show(undefined)
      }}>{item.title}</button>{list(item.items,depth+1)}
    </div>)
  }
  return <div className="pdf-reader">
    <div className="pdf-tools">
      {([['目录',AlignLeft],['搜索',Search],['高亮',Highlighter],['反向链接',Link2]] as const).map(([mode,Icon])=>
        <button key={mode} title={mode} aria-pressed={panel===mode} onClick={()=>toggle(mode)}><Icon/>{mode==='反向链接'&&links.length>0&&links.length}</button>)}
      <div className="pdf-spacer"/>
      <form onSubmit={e=>{e.preventDefault();const field=e.currentTarget.elements.namedItem('page') as HTMLInputElement
        jumpTo(Number(field.value));field.value=String(reader?.view.currentPageNumber||1);field.blur()}}>
        <input aria-label="PDF 页码" key={page} name="page" inputMode="numeric" defaultValue={page} onFocus={e=>e.target.select()} onBlur={e=>e.target.value=String(page)}/>
        / {reader?.view.pagesCount||'–'}
      </form>
      <div className="pdf-spacer"/>
      <button title="缩小" onClick={()=>fit(-1)}><Minus/></button>
      <button className="pdf-scale" title="重置为 100%" onClick={()=>{if(reader)reader.view.currentScale=1}}>{Math.round(scale*100)}%</button>
      <button title="放大" onClick={()=>fit(1)}><Plus/></button>
      <button title="适合宽度" onClick={()=>fit(0)}><ChevronsLeftRight/></button>
    </div>
    <div className="pdf-stage">
      <div ref={host} className="pdf-scroll" tabIndex={0} onPointerDown={()=>{pick(undefined);if(panel!=='搜索')show(undefined)}}
        onMouseUp={()=>requestAnimationFrame(()=>{if(host.current)pick(selectText(host.current))})}>
        <div className="pdfViewer"/>
      </div>
      {!reader&&<div className="pdf-loading">{error||'正在载入 PDF…'}</div>}
      {panel&&<div className="pdf-panel" data-search={panel==='搜索'}>
        <div className="pdf-caption">{panel==='搜索'?<>
          <input ref={input} placeholder="在 PDF 中查找" aria-label="在 PDF 中查找" autoFocus value={query}
            onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)find(true,e.shiftKey)}}/>
          <small>{matches}</small><button title="上一个" onClick={()=>find(true,true)}><ArrowUp/></button>
          <button title="下一个" onClick={()=>find(true)}><ArrowDown/></button>
        </>:<strong>{panel}</strong>}<button title="关闭面板" onClick={()=>show(undefined)}><X/></button></div>
        {panel==='目录'&&(outline.length?list(outline):<p>此文件没有目录</p>)}
        {panel==='高亮'&&(marks.length?marks.map((m,i)=><div className="pdf-row" key={i}>
          <button onClick={()=>{reveal([...m.boxes]);show(undefined)}}>第 {m.boxes[0][0]} 页 · {m.text}</button>
          <button title="删除高亮" onClick={()=>save({...pdf,marks:marks.filter((_,j)=>j!==i)})}><Trash2/></button>
        </div>):<p>选中文字即可高亮</p>)}
        {panel==='反向链接'&&(links.length?links.map(({p,b},i)=><button key={i} onClick={()=>{follow(p.note,b);show(undefined)}}>
          {p.title}<small>{b.text}</small></button>):<p>还没有笔记引用此文件</p>)}
      </div>}
      {choice&&<div className="pdf-choice" style={{left:choice.x,top:choice.y}} onMouseDown={e=>e.preventDefault()}>
        <button title="复制" onClick={()=>void navigator.clipboard.writeText(choice.text).then(close,()=>{document.execCommand('copy');close()})}><Copy/>复制</button>
        <button title="高亮选中内容" onClick={()=>{
          const {text,boxes}=choice
          if(!marks.some(m=>JSON.stringify(m.boxes)===JSON.stringify(boxes)))save({...pdf,marks:[...marks,{text,boxes}]})
          close()
        }}><Highlighter/>高亮</button>
        <button title={target?'引用到「'+titleOf(target)+'」':'在另一栏新建阅读笔记'} onClick={()=>{
          if(cite({text:choice.text,boxes:choice.boxes}))close()
        }}><Quote/>{target?'引用到笔记':'新建并引用'}</button>
      </div>}
    </div>
  </div>
}
