import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {BookOpen,CornerDownLeft,ListTree,FileCode2,Plus,Search} from 'lucide-react'
import {search,type Page} from './knowledge'
import {pageIcon,type Go} from './Navigation'
import './split.css'

export function PaneScroll({id,positions,children}:{id?:string,positions:Map<string,number>,children:ReactNode}){
  const scroller=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const el=scroller.current!
    if(!id)return
    const top=positions.get(id)??0
    el.scrollTop=top
    const frame=requestAnimationFrame(()=>{if(!el.scrollTop)el.scrollTop=top})
    return ()=>{cancelAnimationFrame(frame);positions.set(id,el.scrollTop)}
  },[id,positions])
  return <div className="scroll" ref={scroller} onScroll={e=>{if(id)positions.set(id,e.currentTarget.scrollTop)}}>{children}</div>
}

export function Divider(){
  const ref=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const el=ref.current!
    const parent=el.parentElement!
    const saved=Number(localStorage.getItem('sailpad.split.ratio'))
    resize(saved>=.25&&saved<=.75?saved:.55)
    return ()=>parent.classList.remove('dragging-divider')
  },[])
  function resize(ratio:number){
    const el=ref.current!
    const width=el.parentElement!.clientWidth
    const min=Math.min(.5,Math.max(.25,320/width))
    const fraction=Math.max(min,Math.min(1-min,ratio))
    el.parentElement!.style.setProperty('--left-width',fraction*100+'%')
    el.setAttribute('aria-valuenow',String(Math.round(fraction*100)))
  }
  function save(){
    const parent=ref.current!.parentElement!
    localStorage.setItem('sailpad.split.ratio',String(parseFloat(parent.style.getPropertyValue('--left-width'))/100))
  }
  return <div ref={ref} className="pane-divider" role="separator" tabIndex={0} aria-label="调整左右分栏宽度"
    aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} title="拖动调整宽度，双击平分"
    onPointerDown={e=>{
      if(e.button!==0)return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.parentElement!.classList.add('dragging-divider')
    }}
    onPointerMove={e=>{
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return
      const rect=e.currentTarget.parentElement!.getBoundingClientRect()
      resize((e.clientX-rect.left)/rect.width)
    }}
    onLostPointerCapture={e=>{e.currentTarget.parentElement!.classList.remove('dragging-divider');save()}}
    onDoubleClick={()=>{resize(.5);save()}}
    onKeyDown={e=>{
      if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return
      e.preventDefault()
      resize(e.key==='Home' ? .5 : Number(e.currentTarget.getAttribute('aria-valuenow'))/100+(e.key==='ArrowLeft'?-.03:.03))
      save()
    }}/>
}

export function SideStart({pages,leftId,go,create,diagram,pdf,outline,cancel}:{
  pages:Page[],leftId?:string,go:Go,create:()=>void,diagram:()=>void,pdf:()=>void,outline:()=>void,cancel:()=>void
}){
  const [query,type]=useState('')
  const [index,choose]=useState(0)
  const hits=useMemo(()=>{
    const seen=new Set([leftId])
    return search(pages,query).filter(({page})=>{
      if(seen.has(page.note.id))return false
      seen.add(page.note.id)
      return true
    }).slice(0,query?50:5)
  },[pages,query,leftId])
  const cursor=Math.min(index,hits.length-1)
  const row=useRef<HTMLButtonElement>(null)
  useLayoutEffect(()=>{row.current?.scrollIntoView({block:'nearest'})},[cursor])
  return <div className="side-start">
    <div className="side-search">
      <Search/><input autoFocus aria-label="在右侧打开页面" placeholder="搜索所有页面" value={query}
        onChange={e=>{type(e.target.value);choose(0)}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Escape'){if(query){type('');choose(0)}else cancel()}
          if(!hits.length)return
          if(e.key==='Enter'){const hit=hits[cursor];go(hit.page.note,hit.part)}
          if(['ArrowDown','ArrowUp'].includes(e.key)){
            e.preventDefault()
            choose((cursor+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length)
          }
        }}/>
    </div>
    {!query&&<div className="side-shortcuts">
      <button onClick={create}><Plus/>新建笔记</button>
      <button onClick={pdf}><BookOpen/>打开 PDF</button>
      <button onClick={diagram} title="导入本地网页或 Archify 架构图"><FileCode2/>打开 HTML</button>
      <button onClick={outline} disabled={!leftId}><ListTree/>目录与反向链接</button>
    </div>}
    <div className="side-label">{query?'搜索结果':'最近编辑'}</div>
    {hits.map(({page,part},i)=><button key={page.note.id} className="side-result" ref={cursor===i?row:null}
      aria-pressed={cursor===i} onMouseMove={()=>{if(i!==index)choose(i)}} onClick={()=>go(page.note,part)}>
      {pageIcon(page.note)}
      <span>{page.title}<small>{page.note.folder}{part?.text?' · '+part.text:''}</small></span>
      {cursor===i&&<CornerDownLeft/>}
    </button>)}
    {!hits.length&&<p>{query?'没有匹配的其他页面':'暂无其他页面'}</p>}
  </div>
}
