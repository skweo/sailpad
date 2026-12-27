import {useEffect,useRef,useState} from 'react'
import {getCurrentWindow} from '@tauri-apps/api/window'
import {ChevronLeft,ChevronRight,Copy,Minus,PanelLeft,Square,X} from 'lucide-react'
import './titlebar.css'

type Item={label:string,run:()=>void,shortcut?:string,disabled?:boolean}
type Props={
  hidden:boolean,modalOpen:boolean,toggleSidebar:()=>void,back?:()=>void,forward?:()=>void,
  menus:Record<string,Item[]>,onError:(message:string)=>void
}

export function TitleBar({hidden,modalOpen,toggleSidebar,back,forward,menus,onError}:Props){
  const [win]=useState(getCurrentWindow)
  const [maximized,setMaximized]=useState(false)
  const [open,setOpen]=useState('')
  const bar=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(modalOpen)setOpen('')},[modalOpen])
  useEffect(()=>{
    let active=true
    const sync=()=>win.isMaximized().then(value=>{if(active)setMaximized(value)})
    void sync()
    const unlisten=win.onResized(sync)
    return ()=>{active=false;void unlisten.then(stop=>stop())}
  },[win])
  useEffect(()=>{
    if(!open)return
    const close=()=>setOpen('')
    const outside=(e:Event)=>{if(!bar.current?.contains(e.target as Node))close()}
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=='Escape')return
      bar.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
      close()
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside)
    window.addEventListener('blur',close)
    window.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside)
      window.removeEventListener('blur',close)
      window.removeEventListener('keydown',escape)
    }
  },[open])
  const sidebarLabel=hidden?'展开侧栏':'收起侧栏'
  const maximizeLabel=maximized?'还原窗口':'最大化'
  const fail=()=>onError('窗口操作失败，请重试')
  return <div className="titlebar" data-tauri-drag-region="">
    <button title={sidebarLabel} aria-label={sidebarLabel} aria-expanded={!hidden} disabled={modalOpen} onClick={toggleSidebar}><PanelLeft/></button>
    <button title="后退" disabled={modalOpen||!back} onClick={back}><ChevronLeft/></button>
    <button title="前进" disabled={modalOpen||!forward} onClick={forward}><ChevronRight/></button>
    <div className="app-menus" ref={bar}>
      {Object.entries(menus).map(([name,items])=><div key={name} onMouseEnter={()=>{if(open)setOpen(name)}}>
        <button disabled={modalOpen} aria-haspopup="menu" aria-expanded={open===name} onClick={()=>setOpen(open===name?'':name)}
          onKeyDown={e=>{
            if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return
            e.preventDefault()
            const parent=e.currentTarget.parentElement!
            setOpen(name)
            requestAnimationFrame(()=>{
              const items=parent.querySelectorAll<HTMLButtonElement>('[role=menuitem]:enabled')
              items[e.key==='ArrowDown'?0:items.length-1]?.focus()
            })
          }}>{name}</button>
        {open===name&&<div className="menu" role="menu" onKeyDown={e=>{
          if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return
          e.preventDefault()
          const buttons=Array.from(e.currentTarget.querySelectorAll('button:enabled')) as HTMLButtonElement[]
          const index=buttons.indexOf(document.activeElement as HTMLButtonElement)
          buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()
        }}>
          {items.map(({label,run,shortcut,disabled})=><button key={label} role="menuitem" disabled={disabled}
            onClick={()=>{setOpen('');run()}}>{label}{shortcut&&<kbd>{shortcut}</kbd>}</button>)}
        </div>}
      </div>)}
    </div>
    <div className="window-controls">
      <button title="最小化" onClick={()=>void win.minimize().catch(fail)}><Minus/></button>
      <button title={maximizeLabel} onClick={()=>void win.toggleMaximize().catch(fail)}>{maximized?<Copy/>:<Square/>}</button>
      <button title="关闭窗口" onClick={()=>void win.close().catch(fail)}><X/></button>
    </div>
  </div>
}
