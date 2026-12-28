import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {BookOpen,FileCode2,Network,FileText,Workflow,Table2,X,CornerDownLeft,Link2,ListTree,ArrowUpLeft,Plus,FolderOpen,Clock3} from 'lucide-react'
import type {BlockNoteEditor} from '@blocknote/core'
import type {Note} from './storage'
import {passages,search,type Page,type Anchor} from './knowledge'
import {kindOf,titleOf} from './base/model'
import './navigation.css'

export const pageOf=(note:Note):Page=>({note,title:titleOf(note),kind:kindOf(note),parts:passages(note)})
export type Go=(n:Note,at?:Anchor)=>void
export type Jump=Anchor & {id:string}
export const pageIcon=(n:Note)=>n.pdf?<BookOpen/>:n.diagram?.kind==='web'?<FileCode2/>:n.diagram?<Network/>:n.base?<Table2/>:n.board?<Workflow/>:<FileText/>

type TabProps={
  tabs:Note[],id?:string,go:Go,close:(n:Note)=>void,
  editing?:string,edit:(id?:string)=>void,rename:(title:string)=>void,
  onContextMenu?:(note:Note,x:number,y:number)=>void
}
export function Tabs({tabs,id,go,close,editing,edit,rename,onContextMenu}:TabProps){
  const strip=useRef<HTMLDivElement>(null)
  const [dragging,setDragging]=useState<string>()
  useEffect(()=>{if(dragging&&!tabs.some(n=>n.id===dragging))setDragging(undefined)},[dragging,tabs])
  useLayoutEffect(()=>{
    const el=strip.current!
    el.style.setProperty('--strip-width',Math.max(0,tabs.length*167-3)+'px')
    const reveal=()=>{
      // Fit a whole number of equal tabs, even when both groups share a narrow window.
      const capacity=Math.max(1,Math.min(tabs.length,Math.floor((el.clientWidth+3)/109)))
      const width=Math.min(164,(el.clientWidth+3)/capacity-3)
      el.style.setProperty('--tab-width',Math.max(0,width)+'px')
      const tab=el.querySelector<HTMLElement>('.active')
      if(!tab)return
      // Use layout bounds, unaffected by the tab's entrance animation.
      const left=tab.offsetLeft
      const right=left+tab.offsetWidth
      if(left<el.scrollLeft)el.scrollLeft=left
      else if(right>el.scrollLeft+el.clientWidth)el.scrollLeft=right-el.clientWidth
    }
    reveal()
    const observer=new ResizeObserver(reveal)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[id,tabs.length,tabs.findIndex(n=>n.id===id)])
  return <div className="page-tabs" role="tablist" aria-label="打开的页面" ref={strip}
    onWheel={e=>{if(!e.ctrlKey&&!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY}}>
    {tabs.map(n=><div key={n.id} data-tab-id={n.id} draggable={editing!==n.id} className={(n.id===id?'active ':'')+(dragging===n.id?'dragging':'')}
      onContextMenu={e=>{e.preventDefault();onContextMenu?.(n,e.clientX,e.clientY)}}
      onDragStart={e=>{setDragging(n.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-sailpad-page',n.id)}}
      onDragEnd={()=>setDragging(undefined)}
      onAuxClick={e=>{if(e.button===1)close(n)}}>
      {editing===n.id&&id===n.id?<input autoFocus aria-label={n.pdf||n.diagram?kindOf(n)+'标题':n.board?'画布标题':n.base?'Base 标题':'页面标题'}
        defaultValue={n.title} placeholder={titleOf(n)} onFocus={e=>e.currentTarget.select()}
        onBlur={e=>{if(e.currentTarget.value!==n.title)rename(e.currentTarget.value);edit()}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Escape')e.currentTarget.value=n.title
          if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.currentTarget.blur()}
        }}/>:<button role="tab" aria-selected={n.id===id} title={n.folder+' / '+titleOf(n)}
          onClick={()=>go(n)} onDoubleClick={()=>edit(n.id)}>{pageIcon(n)}<span>{titleOf(n)}</span></button>}
      <button title={'关闭标签「'+titleOf(n)+'」'} onClick={()=>close(n)}><X/></button>
    </div>)}
  </div>
}

export function useJump(editor:BlockNoteEditor,jump:Jump|undefined,expand:(id:string)=>void){
  useEffect(()=>{
    if(jump?.block===undefined)return
    let i=0
    const frames:{level:number,id:string}[]=[]
    let found=''
    function walk(items:typeof editor.document){
      const start=frames.length
      for(const b of items){
        if(i++===jump!.block){found=b.id;return}
        if(b.type==='heading'){
          while(frames.length>start&&frames.at(-1)!.level>=b.props.level)frames.pop()
          frames.push({level:b.props.level,id:b.id})
        }
        if(b.children.length)walk(b.children)
        if(found)return
      }
      frames.length=start
    }
    walk(editor.document)
    if(!found)return
    frames.forEach(f=>expand(f.id))
    let frame=0
    function reveal(attempt=0){
      const dom=editor.prosemirrorView.dom
      const target=dom.querySelector<HTMLElement>('.bn-block[data-id="'+CSS.escape(found)+'"]')??
        dom.querySelectorAll<HTMLElement>('.bn-block[data-id]')[jump!.block!]
      if(target){
        for(let parent=target.parentElement;parent&&parent!==dom;parent=parent.parentElement){
          if(parent.classList.contains('bn-block')){
            parent.querySelector<HTMLElement>(':scope > .bn-toggle-wrapper > .bn-toggle-button[aria-expanded=false]')?.click()
          }
        }
      }
      if(!target||!target.getClientRects().length){
        if(attempt<8)frame=requestAnimationFrame(()=>reveal(attempt+1))
        return
      }
      const block=editor.getBlock(target.dataset.id||found)
      if(block&&Array.isArray(block.content)){
        editor.setTextCursorPosition(block.id,'end')
        dom.focus({preventScroll:true})
      }
      target.scrollIntoView({block:'center'})
      if(!document.querySelector('.app.reduce')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        target.animate([{background:'var(--chip)'},{background:'transparent'}],{duration:1600})
    }
    frame=requestAnimationFrame(()=>reveal())
    return ()=>cancelAnimationFrame(frame)
  },[jump,editor,expand])
}

export function Outline({pages,note,go}:{pages:Page[],note:Note,go:Go}){
  const parts=passages(note)
  const headings=parts.filter(p=>p.level)
  const outgoing=new Set(parts.flatMap(p=>p.links))
  const incoming=pages.flatMap(page=>page.parts.filter(p=>p.links.includes(note.id)).map(part=>({page,part})))
  return <div className="outline">
    <div className="outline-name">{titleOf(note)}</div>
    {note.diagram&&note.diagram.kind!=='web'&&<>
      <h4><Network/>节点 · {note.diagram.nodes.length}</h4>
      {note.diagram.nodes.map(({id,label,detail})=><button key={id} onClick={()=>go(note,{node:id})}>{label}<small>{detail}</small></button>)}
    </>}
    {!note.pdf&&(!note.diagram||note.diagram.kind==='web')&&!note.board&&!note.base&&<>
      <h4><ListTree/>目录</h4>
      {!headings.length&&<p>{note.diagram?'网页中没有标题':'添加标题后自动生成目录'}</p>}
      {headings.map(p=><button key={p.node??p.block} style={{paddingLeft:8+12*(p.level!-1)}} onClick={()=>go(note,p)}>{p.text||'空标题'}</button>)}
    </>}
    <h4><ArrowUpLeft/>反向链接 · {incoming.length}</h4>
    {!incoming.length&&<p>还没有页面引用这里</p>}
    {incoming.map(({page,part},i)=><button key={i} onClick={()=>go(page.note,part)}>{page.title}<small>{part.text}</small></button>)}
    <h4><Link2/>链接到 · {outgoing.size}</h4>
    {pages.filter(p=>outgoing.has(p.note.id)).map(p=><button key={p.note.id} onClick={()=>go(p.note)}>{p.title}<small>{p.note.folder}</small></button>)}
    {!note.pdf&&!note.diagram&&!outgoing.size&&<p>在正文输入 [[ 选择笔记</p>}
  </div>
}

function snippet(text:string,query:string){
  const words=query.trim().split(/\s+/).filter(Boolean).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
  if(!words.length)return text.slice(0,100)
  const pattern=new RegExp('('+words.join('|')+')','ig')
  const start=Math.max(0,text.search(pattern)-24)
  return <>{start>0?'…':''}{text.slice(start,start+100).split(pattern).map((s,i)=>i%2?<mark key={i}>{s}</mark>:s)}</>
}
export function SearchDialog({pages,go,close}:{pages:Page[],go:Go,close:()=>void}){
  const [query,type]=useState('')
  const [kind,filter]=useState('')
  const [cursor,move]=useState(0)
  const [limit,more]=useState(60)
  const hits=useMemo(()=>search(pages,query,kind),[pages,query,kind])
  const active=useRef<HTMLButtonElement>(null)
  useEffect(()=>{active.current?.scrollIntoView({block:'nearest'})},[cursor,kind,query])
  return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
    <section className="finder" role="dialog" aria-label="搜索笔记">
      <div className="modalHead">全局搜索<button title="关闭" onClick={close}><X/></button></div>
      <form onSubmit={e=>{e.preventDefault();const hit=hits[cursor];if(hit)go(hit.page.note,hit.part)}}>
        <input autoFocus aria-label="搜索笔记" placeholder="标题、正文、标签、项目或画布，空格分隔多个关键词" value={query} onChange={e=>{type(e.target.value);move(0);more(60)}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing||!['ArrowDown','ArrowUp'].includes(e.key)||!hits.length)return
            e.preventDefault()
            const next=(cursor+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length
            move(next);more(Math.max(limit,next+1))
          }}/>
      </form>
      <div className="scopes">{['','笔记','画布','架构图','网页','PDF','Base'].map(k=><button key={k} aria-pressed={kind===k} onClick={()=>{filter(k);move(0);more(60)}}>{k||'全部'}</button>)}<small>{hits.length} 个结果</small></div>
      <div className="hit-list">
      {hits.slice(0,limit).map(({page,part},i)=><button key={page.note.id+'-'+i} ref={i===cursor?active:null} aria-pressed={i===cursor} onClick={()=>go(page.note,part)}>
        {pageIcon(page.note)}<span>{snippet(page.title,query)}<small>{snippet(part?.text||page.note.tags||page.kind,query)}</small></span><small>{page.note.folder}</small>{i===cursor&&<CornerDownLeft/>}
      </button>)}
      {!hits.length&&<p>没有匹配的笔记</p>}
      {hits.length>limit&&<button onClick={()=>more(limit+60)}>更多结果</button>}
      </div>
    </section>
  </div>
}

export function TabPicker({pages,folders,folder,go,create,changeFolder,close}:{
  pages:Page[],folders:string[],folder:string,go:Go,create:(kind:'page'|'board'|'base'|'diagram'|'pdf')=>void,changeFolder:(folder:string)=>void,close:()=>void
}){
  const [query,setQuery]=useState('')
  const [cursor,move]=useState(0)
  const scoped=useMemo(()=>pages.filter(page=>page.note.folder===folder),[pages,folder])
  const hits=useMemo(()=>search(scoped,query),[scoped,query])
  const recentFolders=useMemo(()=>{
    const latest=new Map<string,number>()
    for(const page of pages)latest.set(page.note.folder,Math.max(latest.get(page.note.folder)||0,page.note.updated))
    return folders.filter(name=>name!==folder).sort((a,b)=>(latest.get(b)||0)-(latest.get(a)||0))
  },[folders,folder,pages])
  const active=useRef<HTMLButtonElement>(null)
  useEffect(()=>{active.current?.scrollIntoView({block:'nearest'})},[cursor,query])
  useEffect(()=>{
    const onKeyDown=(event:KeyboardEvent)=>{if(event.key==='Escape')close()}
    window.addEventListener('keydown',onKeyDown)
    return ()=>window.removeEventListener('keydown',onKeyDown)
  },[close])
  function open(index:number){
    const hit=hits[index]
    if(hit)go(hit.page.note,hit.part)
  }
  return <div className="overlay tab-picker-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)close()}}>
    <section className="tab-picker" role="dialog" aria-modal="true" aria-label="在当前项目中打开页面">
      <div className="tab-picker-head"><div><strong>打开页面</strong><small>{folder}</small></div><button title="关闭" onClick={close}><X/></button></div>
      <form onSubmit={event=>{event.preventDefault();open(cursor)}}>
        <input autoFocus aria-label="搜索当前项目" placeholder="搜索当前项目中的页面" value={query} onChange={event=>{setQuery(event.target.value);move(0)}}
          onKeyDown={event=>{
            if(event.nativeEvent.isComposing||!['ArrowDown','ArrowUp'].includes(event.key)||!hits.length)return
            event.preventDefault()
            move((cursor+(event.key==='ArrowDown'?1:-1)+hits.length)%hits.length)
          }}/>
      </form>
      <div className="tab-picker-create" aria-label="新建">
        <button onClick={()=>create('page')}><Plus/><span>新建页面</span></button>
        <button onClick={()=>create('board')}><Workflow/><span>新建画布</span></button>
        <button onClick={()=>create('base')}><Table2/><span>新建 Base</span></button>
        <button onClick={()=>create('pdf')}><BookOpen/><span>打开 PDF</span></button>
        <button title="导入本地网页或 Archify 架构图" onClick={()=>create('diagram')}><FileCode2/><span>打开 HTML</span></button>
      </div>
      <div className="tab-picker-list">
        {hits.map(({page,part},index)=><button key={page.note.id+'-'+(part?.block??part?.node??'title')} ref={index===cursor?active:null} aria-pressed={index===cursor}
          onMouseEnter={()=>move(index)} onClick={()=>open(index)}>
          {pageIcon(page.note)}<span>{page.title}<small>{page.kind}{part?.text?' · '+part.text:''}</small></span>
          {index===cursor&&<CornerDownLeft/>}
        </button>)}
        {!hits.length&&<p>{query?'没有匹配的页面':'这个项目还没有页面'}</p>}
        {!query&&recentFolders.length>0&&<div className="tab-picker-recent">
          <div className="tab-picker-section-label"><Clock3/>最近项目</div>
          {recentFolders.slice(0,5).map(name=><button key={name} onClick={()=>{changeFolder(name);setQuery('');move(0)}}>
            <FolderOpen/><span>{name}</span><small>{pages.filter(page=>page.note.folder===name).length} 个页面</small>
          </button>)}
        </div>}
      </div>
    </section>
  </div>
}
