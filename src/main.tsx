import { useLayoutEffect, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import {savePdf,loadPdf,exportPdf,type Excerpt} from './pdf'
import {pdfQuote} from './knowledge'
const PdfView=lazy(()=>import('./PdfView'))
import {HtmlView} from './ArchifyView'
import {diagramName,readDiagram} from './archify'
import {pageIcon,Tabs,Outline,SearchDialog,TabPicker,pageOf,useJump,type Jump,type Go} from './Navigation'
import {Wiki} from './editor/Wiki'
import {passages,prefix,wikiLinkBlock,type Anchor as JumpAnchor,type Page} from './knowledge'
import {opposite,usePanes,type Side} from './panes'
import {Divider,PaneScroll,SideStart} from './SplitView'
import { Maximize2,Minimize2,PanelRight,ArrowLeftToLine,ArrowRightToLine,ListTree,FileCode2,Workflow,Table2,Sun,Moon,Settings,Pin,PinOff,FolderCog,FolderOpen,Archive,FolderMinus, Pencil, Copy, ExternalLink } from 'lucide-react'
import {PreferencesDialog,usePreferences} from './Preferences'
import {ImportCSV} from './ImportCSV'
import {Base} from './base/Base'
import {baseForProject,kindOf,titleOf} from './base/model'
import {Folders} from './Folders'
import {useMath} from './math/Math'
import {formula,tokens} from './math/latex'
import { useFolding } from './folding'
const Canvas=lazy(()=>import('./Canvas'))
import { createRoot,type Root } from 'react-dom/client'
import { BlockNoteView } from '@blocknote/mantine'
import { LinkToolbar,LinkToolbarController,type LinkToolbarProps,FormattingToolbarController, useCreateBlockNote } from '@blocknote/react'
import {schema,highlight} from './editor/code'
import {BlockSelection} from './editor/BlockSelection'
import {BlockControls,InsertMenu} from './editor/InsertMenu'
import {SelectionToolbar} from './editor/Tools'
import { zh } from '@blocknote/core/locales'
import type { BlockNoteEditor } from '@blocknote/core'
import '@blocknote/mantine/style.css'
import { ArchiveRestore, BookOpen, Check, ChevronDown, ChevronRight, Clock3, Download, Ellipsis, FolderClosed, FolderInput, Image as Picture, PanelLeft, Plus, Redo2, Search, Star, Trash2, Undo2, Upload, X } from 'lucide-react'
import { createNote, download, loadNotes, parseBackup, purgeNote, readNote, save, saveBatch, takeWorkspaceWarning, type Note } from './storage'
import { Landscape } from './Landscape'
import './style.css'
import './motion.css'
import './theme.css'
import {EmojiMenu} from './editor/Emoji'
import './editor/editor.css'
import './preferences.css'
import {SidebarResize} from './SidebarResize'
import './base/views.css'
import {local,mcp} from './local'
import {TitleBar} from './TitleBar'
import {getCurrentWindow} from '@tauri-apps/api/window'

const rootHost=window as Window & {__noteOneRoot?:Root}
const root=rootHost.__noteOneRoot??createRoot(document.getElementById('root')!)
rootHost.__noteOneRoot=root
if(import.meta.hot){
  import.meta.hot.dispose(()=>{
    root.unmount()
    delete rootHost.__noteOneRoot
  })
}
type Theme='light'|'dark'
const time=(n:Note)=>new Date(n.updated).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})
type Modal='设置'|'快捷键'|'搜索笔记'|'我的收藏'|'回收站'|'新建项目'|'移动到项目'|'项目设置'|'备份与导入'|'本地文件夹'|null
type SidebarOrder={folders:string[],notes:Record<string,string[]>,pinnedFolders:string[],archivedFolders:string[],projectPaths:Record<string,string>}
type ContextMenuState=
  | {kind:'project',folder:string,x:number,y:number}
  | {kind:'note',noteId:string,x:number,y:number,selectedText?:string}
  | {kind:'tab',side:Side,noteId:string,x:number,y:number}
const sidebarOrderKey='note-one.sidebar.order'
function readSidebarOrder():SidebarOrder{
  try{
    const value=JSON.parse(localStorage.getItem(sidebarOrderKey)||'null') as Partial<SidebarOrder>|null
    return {folders:Array.isArray(value?.folders)?value.folders.filter(x=>typeof x==='string'):[],notes:value?.notes&&typeof value.notes==='object'?Object.fromEntries(Object.entries(value.notes).filter(([,ids])=>Array.isArray(ids)&&ids.every(id=>typeof id==='string'))):{},pinnedFolders:Array.isArray(value?.pinnedFolders)?value.pinnedFolders.filter(x=>typeof x==='string'):[],archivedFolders:Array.isArray(value?.archivedFolders)?value.archivedFolders.filter(x=>typeof x==='string'):[],projectPaths:value?.projectPaths&&typeof value.projectPaths==='object'?Object.fromEntries(Object.entries(value.projectPaths).filter(([,path])=>typeof path==='string')):{}}
  }catch{return {folders:[],notes:{},pinnedFolders:[],archivedFolders:[],projectPaths:{}}}
}

async function uploadFile(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(file)
  })
}

const latexLanguages=new Set(['latex','tex','math','mathematics'])
function formulaMarkdownFromPaste(text:string,language=''){
  const raw=text.replace(/\r\n/g,'\n').trim()
  if(!raw)return null
  const fence=raw.match(/^```([^\n`]*)\n([\s\S]*?)\n?```$/)
  const hinted=fence?.[1].trim().toLowerCase()||language.trim().toLowerCase()
  const source=(fence?.[2]??raw).trim()
  const matches=[...tokens(source)]
  if(matches.length===1&&matches[0][0]===source&&formula(matches[0]))return source
  if(!latexLanguages.has(hinted))return null
  if(!source)return null
  return `$$${source}$$`
}

type OpenSheet={id:string,editor:BlockNoteEditor,base:Note['body'],applying:boolean}
type MCPCommand={id:string,op:string,args:Record<string,unknown>,expectedUpdated?:number}
type ListenerStatus={port:number,error?:string|null}

function ExternalLinkToolbar(props:LinkToolbarProps){
  return props.url.startsWith(prefix)?null:<LinkToolbar {...props}/>
}

function Sheet({note,patch,api,focusTitle,theme,pages,go,jump,create}:{pages:Page[],go:Go,jump?:Jump,create:(title:string)=>Page,theme:Theme,note:Note,patch:(p:Partial<Note>,source?:OpenSheet)=>void,api:React.RefObject<OpenSheet|null>,focusTitle:boolean}){
  const editor=useCreateBlockNote({initialContent:note.body,schema,extensions:[highlight],uploadFile,
    pasteHandler:({event,editor,defaultPasteHandler})=>{
      const text=event.clipboardData?.getData('text/plain')||''
      const html=event.clipboardData?.getData('text/html')||''
      const customLanguage=event.clipboardData?.getData('application/x-note-one-code-language')||''
      const htmlLanguage=html.match(/language-([a-z0-9+#-]+)/i)?.[1]||''
      const language=customLanguage||htmlLanguage
      const markdown=formulaMarkdownFromPaste(text,language)
      if(!markdown)return defaultPasteHandler({prioritizeMarkdownOverHTML:false})
      event.preventDefault()
      editor.pasteMarkdown(markdown)
      return true
    },
    dictionary:{...zh,slash_menu:{...zh.slash_menu,divider:{...zh.slash_menu.divider,
      title:'分割线',subtext:'插入水平分割线',aliases:[...zh.slash_menu.divider.aliases,'分隔线','分割线','水平线','---']}}}})
  useMath(editor)
  const expand=useFolding(editor,note.folded||[],folded=>patch({folded}))
  useJump(editor,jump,expand)
  const sheet=useRef<OpenSheet>({id:note.id,editor,base:note.body,applying:false})
  useLayoutEffect(()=>{
    api.current=sheet.current
    return ()=>{api.current=null}
  },[editor,api])
  useEffect(()=>{
    const view=editor.prosemirrorView
    function codeBlock(node:Node|null){
      const element=node instanceof Element?node:node?.parentElement
      return element?.closest('[data-content-type="codeBlock"]')
    }
    function copy(event:ClipboardEvent){
      const selection=window.getSelection()
      if(!selection||selection.isCollapsed||!event.clipboardData)return
      const range=selection.rangeCount?selection.getRangeAt(0):null
      const start=codeBlock(range?.startContainer??null)
      const end=codeBlock(range?.endContainer??null)
      if(!start||start!==end)return
      const text=selection.toString()
      if(!text)return
      event.preventDefault()
      event.stopImmediatePropagation()
      event.clipboardData.clearData()
      event.clipboardData.setData('text/plain',text)
      const language=start.querySelector('select')?.value?.trim().toLowerCase()
      if(language)event.clipboardData.setData('application/x-note-one-code-language',language)
    }
    view.dom.addEventListener('copy',copy,true)
    return ()=>view.dom.removeEventListener('copy',copy,true)
  },[editor])
  return <article>
    {note.cover&&<Landscape/>}
    <input className="title" aria-label="笔记标题" autoFocus={focusTitle} value={note.title} placeholder="无标题笔记"
      onChange={e=>patch({title:e.target.value})}
      onKeyDown={e=>{
        if(e.key==='Enter'&&!e.nativeEvent.isComposing){
          e.preventDefault()
          editor.setTextCursorPosition(editor.document[0],'start')
          editor.focus()
        }
      }}/>
    <div className="meta"><span className="timestamp"><Clock3 size={15}/>最后编辑于 {time(note)} ·</span><BookOpen size={15}/>{note.folder}</div>
    <BlockNoteView linkToolbar={false} sideMenu={false} slashMenu={false} editor={editor} theme={theme} formattingToolbar={false} emojiPicker={false} onChange={()=>{
      if(!sheet.current.applying&&api.current===sheet.current)patch({body:editor.document},sheet.current)
    }}>
      <LinkToolbarController linkToolbar={ExternalLinkToolbar}/>
      <BlockControls expand={expand}/>
      <InsertMenu expand={expand}/>
      <EmojiMenu/>
      <FormattingToolbarController formattingToolbar={SelectionToolbar}/>
    </BlockNoteView>
    <Wiki editor={editor} pages={pages} open={(p,at)=>go(p.note,at)} create={create}/>
    <BlockSelection editor={editor} expand={expand}/>
  </article>
}

function App({initial}:{initial:Note[]}){
  const settings=usePreferences()
  const {theme}=settings
  const desktop=typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window
  useEffect(()=>{
    if(typeof window==='undefined'||!('__TAURI_INTERNALS__' in window))return
    void getCurrentWindow().setTheme(theme).catch(()=>{})
  },[theme])
  const [notes,setNotes]=useState(initial)
  const live=useRef(initial)
  const active=useMemo(()=>notes.filter(n=>!n.trash),[notes])
  const pages=useMemo(()=>active.map(pageOf),[active])
  const panes=usePanes(initial,active)
  const {id,focused,split,navigate}=panes
  const current=active.find(n=>n.id===id)
  const leftNote=active.find(n=>n.id===panes.visible('left'))
  const scrollPositions=useRef(new Map<string,number>())
  const [editingTab,setEditingTab]=useState<string>()
  const go:Go=(n,at)=>select(n,focused,at)
  const [sidebarOrder,setSidebarOrder]=useState<SidebarOrder>(readSidebarOrder)
  useEffect(()=>{localStorage.setItem(sidebarOrderKey,JSON.stringify(sidebarOrder))},[sidebarOrder])
  const [backupPath,setBackupPath]=useState(()=>localStorage.getItem('autoBackupPath')||'')
  useEffect(()=>{
    if(!desktop||backupPath)return
    void local('backup-directory',{}).then(result=>{
      const path=(result as {path?:string}).path||''
      if(path)setBackupPath(path)
    }).catch(()=>{})
  },[desktop,backupPath])
  const projectPathsSignature=useRef(JSON.stringify(sidebarOrder.projectPaths))
  useEffect(()=>{
    const signature=JSON.stringify(sidebarOrder.projectPaths)
    if(signature===projectPathsSignature.current)return
    projectPathsSignature.current=signature
    const jobs=live.current.filter(note=>sidebarOrder.projectPaths[note.folder]).map(note=>save(note))
    void Promise.allSettled(jobs).then(results=>{
      if(results.some(result=>result.status==='rejected'))notify('部分笔记没有迁入项目文件夹，请检查工作区路径')
    })
  },[sidebarOrder.projectPaths])
  const [showArchived,setShowArchived]=useState(false)
  const allFolders=useMemo(()=>[...new Set([...sidebarOrder.folders,...active.map(n=>n.folder)])],[active,sidebarOrder.folders])
  const folders=useMemo(()=>{
    const visible=[...sidebarOrder.folders,...allFolders.filter(folder=>!sidebarOrder.folders.includes(folder))]
      .filter(folder=>showArchived||!sidebarOrder.archivedFolders.includes(folder))
    const pinned=new Set(sidebarOrder.pinnedFolders)
    const order=new Map(visible.map((folder,index)=>[folder,index]))
    return visible.sort((a,b)=>(Number(pinned.has(b))-Number(pinned.has(a)))||(order.get(a)!-order.get(b)!))
  },[allFolders,sidebarOrder.folders,sidebarOrder.pinnedFolders,sidebarOrder.archivedFolders,showArchived])
  function orderedNotes(folder:string){
    const list=active.filter(n=>n.folder===folder)
    const order=sidebarOrder.notes[folder]||[]
    const rank=new Map(order.map((id,index)=>[id,index]))
    return list.sort((a,b)=>{
      const pinned=(b.pinnedAt?1:0)-(a.pinnedAt?1:0)
      if(pinned)return pinned
      return (rank.get(a.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.id)??Number.MAX_SAFE_INTEGER)||b.updated-a.updated
    })
  }
  function updateSidebarOrder(next:SidebarOrder){setSidebarOrder(next)}
  function selectProject(folder:string){setSelectedFolder(folder)}
  function createProject(name:string,workspace:string){
    const next=name.trim()
    if(!next)return
    if(!workspace){notify('请先选择项目工作区');return}
    if(allFolders.includes(next)){notify('该项目已存在');return}
    setSidebarOrder(old=>({...old,folders:[...old.folders,next],projectPaths:{...old.projectPaths,[next]:workspace}}))
    selectProject(next)
    setExpanded(old=>old.includes(next)?old:[...old,next])
    show(null)
    notify('项目已创建')
  }
  function renameFolder(from:string,to:string){
    const next=to.trim()
    if(!next){setRenameProject(null);return}
    if(next===from){setRenameProject(null);return}
    if(allFolders.includes(next)){notify('该项目已存在');return}
    const affected=live.current.filter(n=>n.folder===from)
    affected.forEach(n=>storeNote({...n,folder:next,base:n.base?.scope==='project'?{...n.base,scopeFolder:next}:n.base,updated:Date.now()}))
    setSidebarOrder(old=>{
      const notes={...old.notes,[next]:old.notes[from]||[]}
      delete notes[from]
      const projectPaths={...old.projectPaths}
      if(projectPaths[from]){projectPaths[next]=projectPaths[from];delete projectPaths[from]}
      return {...old,folders:old.folders.map(x=>x===from?next:x),notes,pinnedFolders:old.pinnedFolders.map(x=>x===from?next:x),archivedFolders:old.archivedFolders.map(x=>x===from?next:x),projectPaths}
    })
    setSelectedFolder(next)
    setExpanded(old=>old.map(x=>x===from?next:x))
    setRenameProject(null)
    setContextMenu(null)
    notify('项目已重命名')
  }
  function toggleProjectPin(folder:string){
    setSidebarOrder(old=>({...old,pinnedFolders:old.pinnedFolders.includes(folder)?old.pinnedFolders.filter(x=>x!==folder):[...old.pinnedFolders,folder]}))
    setContextMenu(null)
  }
  function archiveProject(folder:string){
    const archived=sidebarOrder.archivedFolders.includes(folder)
    setSidebarOrder(old=>({...old,archivedFolders:archived?old.archivedFolders.filter(x=>x!==folder):[...old.archivedFolders,folder]}))
    setContextMenu(null)
    if(!archived&&selectedFolder===folder)setSelectedFolder(folders.find(x=>x!==folder)||'')
    notify(archived?'项目已恢复':'项目已归档')
  }
  function removeProject(folder:string){
    const hasPages=active.some(n=>n.folder===folder)
    if(hasPages){notify('请先移动或删除项目内的页面');setContextMenu(null);return}
    setSidebarOrder(old=>{const projectPaths={...old.projectPaths};delete projectPaths[folder];return {...old,folders:old.folders.filter(x=>x!==folder),pinnedFolders:old.pinnedFolders.filter(x=>x!==folder),archivedFolders:old.archivedFolders.filter(x=>x!==folder),projectPaths}})
    setContextMenu(null)
    notify('项目已移除')
  }
  async function chooseFolder(){
    const result=await local('open',{kind:'pick'}) as {cancelled?:boolean,path?:string}
    return result.cancelled?'':(result.path||'')
  }
  async function chooseBackupDirectory(){
    try{
      const path=await chooseFolder()
      if(!path)return
      localStorage.setItem('autoBackupPath',path)
      setBackupPath(path)
      notify('自动备份位置已更新')
    }catch(e){notify(e instanceof Error?e.message:'无法选择备份文件夹')}
  }
  function workspaceName(path:string){
    return path.replace(/[\\/]+$/,'').split(/[\\/]/).pop()||'新项目'
  }
  async function pickNewProjectWorkspace(){
    setWorkspaceBusy(true)
    try{
      const path=await chooseFolder()
      if(path){
        setProjectWorkspacePath(path)
        if(!query.trim())setQuery(workspaceName(path))
      }
    }catch(e){notify(e instanceof Error?e.message:'无法选择项目工作区')}
    finally{setWorkspaceBusy(false)}
  }
  async function chooseProjectWorkspace(folder?:string){
    try{
      const path=await chooseFolder()
      if(!path)return ''
      if(folder){
        const previous=sidebarOrder.projectPaths[folder]
        if(desktop&&path!==previous){
          const hashes=new Set(live.current.flatMap(n=>n.folder===folder&&n.pdf?[n.pdf.hash]:[]))
          for(const hash of hashes)await savePdf(await loadPdf(hash,previous),path)
        }
        setSidebarOrder(old=>({...old,projectPaths:{...old.projectPaths,[folder]:path}}))
      }
      return path
    }catch(e){notify(e instanceof Error?e.message:'无法打开项目目录')}
    return ''
  }
  async function openProjectDirectory(folder:string){
    try{
      let path=sidebarOrder.projectPaths[folder]
      if(!path)path=await chooseProjectWorkspace(folder)
      if(!path)return
      await local('open',{kind:'custom',path})
      notify('已打开项目文件夹')
    }catch(e){notify(e instanceof Error?e.message:'无法打开项目文件夹')}
    setContextMenu(null)
  }
  function moveSidebarItem<T>(items:T[],from:number,to:number){
    const next=items.slice(),[item]=next.splice(from,1)
    next.splice(Math.max(0,Math.min(to,next.length)),0,item)
    return next
  }
  function handleSidebarDrop(e:React.DragEvent, target:{type:'folder',folder:string,after?:boolean}|{type:'note',folder:string,noteId:string,after?:boolean}){
    e.preventDefault()
    const raw=e.dataTransfer.getData('text/plain')
    if(!raw)return
    const [kind,...rest]=raw.split(':')
    if(kind==='folder'){
      const source=rest.join(':')
      if(target.type!=='folder'||source===target.folder)return
      const nextFolders=folders.slice(),from=nextFolders.indexOf(source),to=nextFolders.indexOf(target.folder)
      if(from<0||to<0)return
      const insert=to+(target.after?1:0)-(from<to?1:0)
      const reordered=moveSidebarItem(nextFolders,from,insert)
      const hidden=sidebarOrder.folders.filter(folder=>!nextFolders.includes(folder))
      const discovered=allFolders.filter(folder=>!nextFolders.includes(folder)&&!hidden.includes(folder))
      updateSidebarOrder({...sidebarOrder,folders:[...reordered,...hidden,...discovered]})
      return
    }
    if(kind!=='note')return
    const noteId=rest.join(':')
    const note=live.current.find(n=>n.id===noteId&&!n.trash)
    if(!note)return
    const sourceFolder=note.folder
    const destinationFolder=target.folder
    const sourceIds=orderedNotes(sourceFolder).map(n=>n.id).filter(id=>id!==noteId)
    const destinationIds=destinationFolder===sourceFolder?sourceIds:orderedNotes(destinationFolder).map(n=>n.id).filter(id=>id!==noteId)
    if(target.type==='note'){
      const targetIndex=destinationIds.indexOf(target.noteId)
      if(targetIndex<0)return
      destinationIds.splice(Math.max(0,targetIndex+(target.after?1:0)),0,noteId)
    }else destinationIds.push(noteId)
    const notes={...sidebarOrder.notes,[sourceFolder]:sourceIds,[destinationFolder]:destinationIds}
    updateSidebarOrder({...sidebarOrder,notes})
    if(sourceFolder!==destinationFolder)storeNote({...note,folder:destinationFolder,base:note.base?.scope==='project'?{...note.base,scopeFolder:destinationFolder}:note.base,updated:Date.now()})
  }
  const [expanded,setExpanded]=useState([current?.folder])
  const [selectedFolder,setSelectedFolder]=useState(()=>current?.folder||folders[0]||'')
  const mcpFolder=useRef(selectedFolder)
  mcpFolder.current=selectedFolder
  const [contextMenu,setContextMenu]=useState<ContextMenuState|null>(null)
  const [renameProject,setRenameProject]=useState<string|null>(null)
  const [renameDraft,setRenameDraft]=useState('')
  const [projectWorkspacePath,setProjectWorkspacePath]=useState('')
  const [workspaceBusy,setWorkspaceBusy]=useState(false)
  useEffect(()=>{
    if(current?.folder&&selectedFolder!==current.folder)setSelectedFolder(current.folder)
  },[current?.folder])
  const [hidden,setHidden]=useState(false)
  const [menu,setMenu]=useState<Side|false>(false)
  const [modal,setModal]=useState<Modal>(null)
  const [tabPickerOpen,setTabPickerOpen]=useState(false)
  const [tabPickerFolder,setTabPickerFolder]=useState('')
  const [query,setQuery]=useState('')
  const [msg,setMsg]=useState('')
  const [saving,setSaving]=useState(false)
  const [failed,setFailed]=useState(false)
  const errors=useRef(new Set<string>())
  const channel=useRef<BroadcastChannel|null>(null)
  const [stale,setStale]=useState(new Set<string>())
  const [revision,refresh]=useState<Record<string,number>>({})
  function reload(key:string){
    refresh(old=>({...old,[key]:(old[key]||0)+1}))
  }
  function clearStale(key:string){
    setStale(old=>{
      if(!old.has(key))return old
      const next=new Set(old)
      next.delete(key)
      return next
    })
  }
  const unsaved=useRef(new Set<string>())
  const pending=useRef(0)
  const backupTimer=useRef<number|undefined>(undefined)
  const backupInFlight=useRef(false)
  const backupQueued=useRef(false)
  const mcpTimer=useRef<number|undefined>(undefined)
  const mcpPollBusy=useRef(false)
  const visibleIds=useRef(new Set<string|undefined>())
  const leftId=panes.visible('left'),rightId=panes.visible('right')
  useLayoutEffect(()=>{
    visibleIds.current=new Set([leftId,rightId])
    for(const key of stale)if(!visibleIds.current.has(key))void sync(key)
  },[leftId,rightId,stale])
  function replace(note:Note){
    const all=live.current
    live.current=all.some(x=>x.id===note.id)?all.map(x=>x.id===note.id?note:x):[...all,note]
    setNotes(live.current)
    scheduleMCPState()
  }
  async function sync(key:string,force=false){
    const snapshot=live.current.find(n=>n.id===key)
    const disk=await readNote(key)
    if(!disk||unsaved.current.has(key)||snapshot!==live.current.find(n=>n.id===key))return
    if(visibleIds.current.has(key)){
      if(!force){setStale(old=>new Set(old).add(key));return}
      reload(key)
    }
    clearStale(key)
    replace(disk)
  }
  useEffect(()=>{
    if(typeof BroadcastChannel==='undefined')return
    const bus=new BroadcastChannel('note-one-v1')
    channel.current=bus
    bus.onmessage=e=>{if(typeof e.data==='string')void sync(e.data)}
    return ()=>bus.close()
  },[])
  const editors={left:useRef<OpenSheet|null>(null),right:useRef<OpenSheet|null>(null)}
  const composing=()=>Object.values(editors).some(ref=>ref.current?.editor.prosemirrorView.composing)
  const deferredCommands=useRef<MCPCommand[]>([])
  const [listener,setListener]=useState<ListenerStatus>()
  const listenerError=useRef('')
  const lastPublished=useRef<Note[]>([])
  const publishing=useRef(Promise.resolve())
  type BoardActions={undo:()=>void,redo:()=>void}
  const boards={left:useRef<BoardActions|null>(null),right:useRef<BoardActions|null>(null)}
  const file=useRef<HTMLInputElement>(null)
  const pdfInput=useRef<HTMLInputElement>(null)
  const diagramInput=useRef<HTMLInputElement>(null)
  const destination=useRef<{folder:string,side:Side}>(null)
  const newId=useRef('')
  const timer=useRef<number|undefined>(undefined)
  const notify=(message:string)=>{
    setMsg(message)
    window.clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>setMsg(''),3000)
  }
  useEffect(()=>{
    const warning=takeWorkspaceWarning()
    if(warning)notify(warning)
  },[])
  async function copyText(text:string,message:string){
    try{await navigator.clipboard.writeText(text);notify(message)}catch{notify('无法复制到剪贴板')}
  }
  async function autoBackup(){
    if(localStorage.getItem('autoBackupEnabled')==='false')return
    if(backupInFlight.current){backupQueued.current=true;return}
    backupInFlight.current=true
    try{
      await local('backup',{
        format:'note-one/1',
        notes:live.current,
        directory:localStorage.getItem('autoBackupPath')||undefined
      })
    }catch{
      notify('自动备份失败，请检查备份目录')
    }finally{
      backupInFlight.current=false
      if(backupQueued.current){
        backupQueued.current=false
        scheduleAutoBackup()
      }
    }
  }
  function scheduleAutoBackup(){
    if(localStorage.getItem('autoBackupEnabled')==='false')return
    window.clearTimeout(backupTimer.current)
    backupTimer.current=window.setTimeout(()=>void autoBackup(),1800)
  }
  function publishMCPState(){
    publishing.current=publishing.current.then(async()=>{
      const notes=live.current
      // The viewer and embedded fonts need not travel across the bridge on each edit.
      await mcp({kind:'state',format:'note-one/1',notes:notes.map(n=>n.diagram?{...n,diagram:{name:n.diagram.name}}:n)})
      lastPublished.current=notes
    }).catch(()=>notify('MCP 笔记状态同步失败'))
    return publishing.current
  }
  function scheduleMCPState(){
    window.clearTimeout(mcpTimer.current)
    mcpTimer.current=window.setTimeout(()=>void publishMCPState(),350)
  }
  function blockFromMCP(args:Record<string,unknown>){
    const type=typeof args.type==='string'?args.type:'paragraph'
    const content=typeof args.content==='string'?args.content:''
    const block:Record<string,unknown>={id:crypto.randomUUID(),type,content}
    if(type==='heading')block.props={level:args.level===1||args.level===3?args.level:2}
    if(type==='codeBlock')block.props={language:typeof args.language==='string'?args.language:'text'}
    if(type==='checkListItem')block.props={checked:Boolean(args.checked)}
    return block
  }
  function noteByIdOrTitle(value:unknown){
    if(typeof value!=='string')return undefined
    return live.current.find(n=>n.id===value)||live.current.find(n=>titleOf(n)===value)
  }
  // A second command or keystroke may arrive before React renders the first.
  // Update the mounted editor and its body reference together in one turn.
  function writeBody(note:Note,body:Note['body'],append=false){
    if(note.pdf)throw Error('PDF 原文为只读，请在笔记中添加内容')
    if(note.diagram)throw Error('HTML 预览为只读，请在笔记中添加内容')
    const sheet=Object.values(editors).find(ref=>ref.current?.id===note.id)?.current
    if(sheet?.id===note.id){
      if(sheet.base!==note.body)throw Error('编辑器正在同步，请稍后重试')
      const {editor}=sheet
      sheet.applying=true
      try{
        editor.transact(tr=>{
          tr.setMeta('addToHistory',false)
          const current=editor.document
          if(append)editor.insertBlocks(body,current[current.length-1],'after')
          else editor.replaceBlocks(current,body)
        })
        body=sheet.base=editor.document
      }finally{sheet.applying=false}
    }else if(append)body=[...note.body,...body]
    return storeNote({...note,body,updated:Date.now()})
  }
  function applyMCPCommand(command:MCPCommand):Promise<boolean>{
    const args=command.args||{}
    if(command.op==='create_note'){
      const n=createNote(typeof args.folder==='string'&&args.folder.trim()?args.folder:(mcpFolder.current||'我的项目'),typeof args.title==='string'?args.title:'')
      if(typeof args.content==='string'&&args.content)n.body=[blockFromMCP(args) as never]
      return storeNote(n)
    }
    const note=noteByIdOrTitle(args.id??args.title)
    if(!note)throw Error('找不到指定笔记')
    if(command.op==='update_note'){
      const published=lastPublished.current.find(n=>n.id===note.id)
      if((command.expectedUpdated!==undefined&&command.expectedUpdated!==note.updated)||
        unsaved.current.has(note.id)||(typeof args.content==='string'&&published?.body!==note.body)||
        (typeof args.title==='string'&&published?.title!==note.title))throw Error('笔记有尚未同步的修改，已取消替换。请重新读取后再试。')
      const next={...note,updated:Date.now()}
      if(typeof args.title==='string')next.title=args.title
      if(typeof args.content==='string')return writeBody(next,[blockFromMCP(args) as never])
      return storeNote(next)
    }
    if(command.op==='append_block')return writeBody(note,[blockFromMCP(args) as never],true)
    if(command.op==='move_block'){
      const from=Number(args.fromIndex),to=Number(args.toIndex)
      if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=note.body.length||to>=note.body.length)throw Error('区块索引超出范围')
      const body=[...note.body]
      const [moved]=body.splice(from,1)
      body.splice(to,0,moved)
      return writeBody(note,body)
    }
    if(command.op==='link_notes'){
      const target=noteByIdOrTitle(args.targetId??args.targetTitle)
      if(!target)throw Error('找不到要链接的目标笔记')
      if(note.pdf||target.pdf)throw Error('请从笔记中引用 PDF')
      if(note.diagram||target.diagram)throw Error('HTML 预览为只读，请在笔记中插入链接')
      const writes:Promise<boolean>[]=[]
      const link=(from:Note,to:Note)=>writeBody(from,[{id:crypto.randomUUID(),...wikiLinkBlock(to.id,titleOf(to))} as never],true)
      if(!passages(note).some(part=>part.links.includes(target.id)))writes.push(link(note,target))
      if(note.id!==target.id&&!passages(target).some(part=>part.links.includes(note.id)))writes.push(link(target,note))
      return Promise.all(writes).then(results=>results.every(Boolean))
    }
    if(command.op==='delete_note'||command.op==='restore_note'){
      return storeNote({...note,trash:command.op==='delete_note',updated:Date.now()})
    }
    throw Error('不支持的 MCP 操作')
  }
  async function pollMCPCommands(){
    if(mcpPollBusy.current||composing())return
    mcpPollBusy.current=true
    try{
      const result=await mcp({kind:'poll'}) as {commands?:MCPCommand[],listener?:ListenerStatus}
      const status=result.listener
      if(status)setListener(old=>old?.port===status.port&&old.error===status.error?old:status)
      const warning=status?.error?'MCP 端口 '+status.port+' 未能监听，正在重试。'+status.error:''
      if(warning!==listenerError.current){
        listenerError.current=warning
        notify(warning||'MCP 连接已恢复')
      }
      deferredCommands.current.push(...result.commands||[])
      if(!deferredCommands.current.length||composing())return
      const receipts=await Promise.all(deferredCommands.current.splice(0).map(async command=>{
        try{
          const saved=await applyMCPCommand(command)
          if(!saved)throw Error('笔记未能正常保存，请检查工作区和冲突副本')
          return {id:command.id,saved}
        }catch(e){
          const error=e instanceof Error?e.message:'MCP 操作失败'
          notify(error)
          return {id:command.id,saved:false,error}
        }
      }))
      window.clearTimeout(mcpTimer.current)
      await publishMCPState()
      await Promise.all(receipts.map(receipt=>mcp({kind:'ack',...receipt})))
    }catch{
      if(!listenerError.current)notify('MCP 桥接通信失败，正在重试')
      listenerError.current='unavailable'
    }finally{mcpPollBusy.current=false}
  }
  function show(which:Modal){
    setQuery('')
    if(which==='新建项目'||which===null)setProjectWorkspacePath('')
    setModal(which)
    setMenu(false)
  }
  function select(n?:Note,side:Side=focused,at?:JumpAnchor,transfer=false){
    if(!n)return
    setEditingTab(undefined)
    panes.open(n.id,side,at,transfer)
    newId.current=''
    setSelectedFolder(n.folder)
    setExpanded(old=>old.includes(n.folder)?old:[...old,n.folder])
    show(null)
  }
  function storeNote(n:Note){
    const previous=live.current.find(x=>x.id===n.id)
    unsaved.current.add(n.id)
    replace(n)
    scheduleAutoBackup()
    pending.current++
    setSaving(true)
    return save(n,previous).then(({note,copy})=>{
      channel.current?.postMessage(n.id)
      if(copy){
        replace(copy)
        channel.current?.postMessage(copy.id)
        notify('检测到跨窗口修改，已保留「'+copy.title+'」')
      }
      if(live.current.find(x=>x.id===n.id)===n){
        unsaved.current.delete(n.id)
        errors.current.delete(n.id)
        if(JSON.stringify(note)!==JSON.stringify(n)){
          replace(note)
          if(visibleIds.current.has(n.id))reload(n.id)
        }
        clearStale(n.id)
      }
      return !copy
    },()=>{errors.current.add(n.id);return false}).finally(()=>{
      setFailed(errors.current.size>0)
      if(--pending.current===0)setSaving(false)
    })
  }
  function patch(p:Partial<Note>,source?:OpenSheet,key=id){
    const latest=live.current.find(n=>n.id===key&&!n.trash)
    if(!latest)return
    if(source&&p.body){
      if(source.base!==latest.body){
        storeNote({...latest,id:crypto.randomUUID(),title:titleOf(latest)+'（编辑副本）',body:p.body,updated:Date.now()})
        notify('正文已更新，本次输入已保留在编辑副本中')
        reload(latest.id)
        return
      }
      source.base=p.body
    }
    storeNote({...latest,...p,updated:Date.now()})
  }
  function add(folder=selectedFolder||current?.folder||folders[0]||'我的项目',board=false,base=false,favorite=false,side:Side=focused){
    const n=createNote(folder)
    n.favorite=favorite
    if(base)n.base=baseForProject(folder)
    if(board)n.board={nodes:[],edges:[]}
    storeNote(n)
    selectProject(folder)
    select(n,side)
    newId.current=n.id
    if(board||base)setEditingTab(n.id)
  }
  function choosePdf(folder=selectedFolder||current?.folder||folders[0]||'我的项目',side:Side=focused){
    destination.current={folder,side}
    pdfInput.current?.click()
  }
  async function importPdf(file:File,folder:string){
    if(file.size>128*1024*1024)throw Error('PDF 不可超过 128 MB')
    const data=await file.arrayBuffer()
    if(new TextDecoder().decode(data.slice(0,5))!=='%PDF-')throw Error('文件不是有效的 PDF')
    const {validateDocument}=await import('./pdfDocument')
    await validateDocument(data)
    const hash=await savePdf(data,sidebarOrder.projectPaths[folder])
    const existing=live.current.find(n=>!n.trash&&n.folder===folder&&n.pdf?.hash===hash)
    if(existing){
      reload(existing.id)
      return existing
    }
    const note={...createNote(folder,file.name.slice(0,-4)),pdf:{name:file.name,hash}}
    if(!await storeNote(note))throw Error('PDF 记录保存失败')
    return note
  }
  function downloadPdf(note:Note){
    if(note.pdf)void exportPdf(note.pdf,sidebarOrder.projectPaths[note.folder]).catch(()=>notify('文件缺失，请重新导入原 PDF'))
  }
  function cite(source:Note,side:Side,excerpt:Excerpt){
    const to=opposite(side),sheet=editors[to].current
    const block=pdfQuote(source.id,titleOf(source),excerpt)
    if(sheet&&panes.visible(to)===sheet.id){
      const target=live.current.find(n=>n.id===sheet.id&&!n.trash)
      if(!target||sheet.base!==target.body||sheet.editor.prosemirrorView.composing){
        notify('笔记正在同步或输入中，请稍后重试')
        return false
      }
      const {editor}=sheet
      const cursor=editor.getTextCursorPosition().block
      if(cursor.type==='paragraph'&&!cursor.content?.length&&!cursor.children.length)
        editor.replaceBlocks([cursor],[block])
      else editor.insertBlocks([block],cursor,'after')
      notify('已引用到「'+titleOf(target)+'」')
    }else{
      const target=createNote(source.folder,titleOf(source)+' · 阅读笔记',[block,{type:'paragraph'}])
      void storeNote(target)
      select(target,to,undefined,true)
    }
    return true
  }
  function chooseHtml(folder=selectedFolder||current?.folder||folders[0]||'我的项目',side:Side=focused){
    destination.current={folder,side}
    diagramInput.current?.click()
  }
  async function importDocuments(files:File[],folder:string,side:Side){
    if(!files.length)return
    let first:Note|undefined,failures=0,reason=''
    for(const file of files){
      try{
        if(/\.pdf$/i.test(file.name)){
          const pdf=await importPdf(file,folder)
          first??=pdf
          continue
        }
        const {title,diagram}=await readDiagram(file)
        const found=live.current.find(n=>!n.trash&&n.folder===folder&&n.diagram?.name===file.name&&n.diagram.html===diagram.html)
        const note=found||{...createNote(folder,title),diagram}
        if(!found){
          await save(note)
          replace(note)
          channel.current?.postMessage(note.id)
          scheduleAutoBackup()
        }
        first??=note
      }catch(error){
        failures++
        reason=error instanceof Error?error.message:String(error||'文件保存失败')
      }
    }
    if(first)select(first,side,undefined,true)
    if(failures)notify((files.length>1?failures+' 个文件未导入 · ':'')+reason)
    else if(first)notify((files.length>1?'已打开 '+files.length+' 个文件':'已打开'+kindOf(first))+' · '+folder)
  }
  function followHtml(folder:string,side:Side,href:string){
    const key=diagramName(href)
    if(!key){notify('仅支持项目内的 HTML 链接');return}
    const targets=active.filter(n=>n.folder===folder&&n.diagram?.name.toLowerCase()===key)
    if(!targets.length){notify('请先在当前项目导入 '+key);return}
    if(targets.length>1){notify('项目中有多份同名 HTML，请从侧栏选择');return}
    const hash=href.indexOf('#')
    select(targets[0],side,hash>=0&&targets[0].diagram?.kind==='web'?{fragment:href.slice(hash+1)}:undefined)
  }
  function togglePin(noteId:string){
    const note=live.current.find(n=>n.id===noteId&&!n.trash)
    if(note)storeNote({...note,pinnedAt:note.pinnedAt?undefined:Date.now()})
  }
  function trash(noteId:string){
    const note=live.current.find(n=>n.id===noteId&&!n.trash)
    if(!note)return
    storeNote({...note,trash:true,trashedAt:Date.now(),updated:Date.now()})
    if(noteId===id&&!split&&panes.tabs('left').length<=1)select(active.find(n=>n.id!==noteId))
    setMenu(false)
    setContextMenu(null)
    notify('已移入回收站，可随时恢复')
  }
  function restoreNote(note:Note){
    const restored={...note,trash:false,trashedAt:undefined,updated:Date.now()}
    storeNote(restored)
    select(restored)
  }
  async function permanentlyDelete(noteId:string){
    const note=live.current.find(item=>item.id===noteId&&item.trash)
    if(!note)return
    if(!window.confirm(`永久删除“${titleOf(note)}”？此操作无法撤销。`))return
    try{
      await purgeNote(note,live.current.filter(item=>item.id!==note.id))
      const next=live.current.filter(item=>item.id!==note.id)
      live.current=next
      setNotes(next)
      scheduleMCPState()
      scheduleAutoBackup()
      setContextMenu(null)
      notify('已永久删除')
    }catch(error){
      notify(error instanceof Error?error.message:'永久删除失败，请稍后重试')
    }
  }
  function move(folder:string){
    patch({folder})
    selectProject(folder)
    setExpanded(old=>old.includes(folder)?old:[...old,folder])
    show(null)
  }
  async function restore(f:File){
    try{
      const imported=parseBackup(await f.text())
      await saveBatch(imported)
      for(const item of imported)channel.current?.postMessage(item.id)
      live.current=[...imported,...live.current]
      setNotes(live.current)
      select(imported.find(n=>!n.trash)||current)
      notify('已导入 '+imported.length+' 篇笔记')
    }catch{show(null);notify('无法导入，请检查备份格式与浏览器剩余空间')}
  }

  useEffect(()=>{
    document.title=current?titleOf(current)+' · Sailpad':'Sailpad'
  },[current?.title,id])
  useEffect(()=>{
    void publishMCPState()
    const timer=window.setInterval(()=>void pollMCPCommands(),700)
    return ()=>window.clearInterval(timer)
  },[])
  useEffect(()=>{
    if(!desktop)return
    const stop=getCurrentWindow().onCloseRequested(async event=>{
      const deadline=Date.now()+3000
      while((pending.current||deferredCommands.current.length||mcpPollBusy.current)&&Date.now()<deadline){
        await new Promise(resolve=>window.setTimeout(resolve,50))
      }
      if(pending.current||deferredCommands.current.length||mcpPollBusy.current){
        event.preventDefault()
        notify('正在保存笔记，请稍后再关闭')
      }else if(errors.current.size&&!window.confirm('仍有笔记保存失败。建议取消并导出备份。确定放弃未保存的修改并退出吗？')){
        event.preventDefault()
        show('备份与导入')
      }
    })
    return ()=>{void stop.then(unlisten=>unlisten())}
  },[desktop])
  useEffect(()=>{
    function outside(e:PointerEvent){
      if(!(e.target as Element)?.closest?.('header .popup'))setMenu(false)
      if(!(e.target as Element)?.closest?.('.context-menu'))setContextMenu(null)
    }
    function context(e:MouseEvent){
      const target=e.target instanceof Element?e.target:null
      if(!target?.closest('.app')||target.closest('.context-menu'))return
      if(target.closest('.pdf-reader')&&!target.closest('input')){e.preventDefault();return}
      if(target.closest('.workspace'))return
      if(target.closest('input,textarea,select'))return
      e.preventDefault()
      const editorSurface=target.closest('article,.document-frame')
      const key=editorSurface?.closest<HTMLElement>('[data-pane]')?.dataset.note
      if(key){
        const selectedText=window.getSelection()?.toString().trim()||undefined
        setContextMenu({kind:'note',noteId:key,x:e.clientX,y:e.clientY,selectedText})
      }
    }
    function keyboard(e:KeyboardEvent){
      if(e.isComposing)return
      if(e.key==='Escape'){show(null);return}
      if(modal||tabPickerOpen)return
      if(e.ctrlKey||e.metaKey){
        if(!e.altKey&&!e.shiftKey&&(e.code==='Backslash'||e.key==='\\')&&!document.querySelector('[role="dialog"]')){
          e.preventDefault()
          if(!e.repeat)setHidden(old=>!old)
          return
        }
        if(e.altKey&&e.code==='KeyS'){
          e.preventDefault()
          if(!e.repeat){
            panes.toggle()
            requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-focused=true] :is(.side-search input,.bn-editor[contenteditable=true])')?.focus({preventScroll:true}))
          }
          return
        }
        if(e.key===','){e.preventDefault();show('设置')}
        if(e.key.toLowerCase()==='k'&&!window.getSelection()?.toString()){e.preventDefault();show('搜索笔记')}
        if(e.altKey&&e.code==='KeyN'){e.preventDefault();add()}
      }
    }
    function leave(e:BeforeUnloadEvent){
      if(pending.current||errors.current.size||deferredCommands.current.length){
        void autoBackup()
        e.preventDefault()
        e.returnValue=true
      }
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('contextmenu',context,true)
    window.addEventListener('keydown',keyboard,true)
    window.addEventListener('beforeunload',leave)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('contextmenu',context,true)
      window.removeEventListener('keydown',keyboard,true)
      window.removeEventListener('beforeunload',leave)
    }
  })

  const results=modal==='回收站'?notes.filter(n=>n.trash):modal==='我的收藏'?active.filter(n=>n.favorite):
    []
  const folderDialog=modal==='移动到项目'||modal==='新建项目'
  const toggleSidebar=()=>setHidden(old=>!old)
  const toggleTheme=()=>settings.update('theme',theme==='light'?2:1)
  const outline=split&&panes.tool==='outline'&&!!leftNote
  const toggleOutline=()=>outline?panes.dismiss():panes.display('outline')
  const undo=()=>(current?.board?boards[focused].current:editors[focused].current?.editor)?.undo()
  const redo=()=>(current?.board?boards[focused].current:editors[focused].current?.editor)?.redo()
  const themeLabel=theme==='dark'?'切换到亮色主题':'切换到暗色主题'
  const outlineLabel=outline?'隐藏目录与反向链接':'显示左栏目录与反向链接'
  const splitLabel=split?'收起右栏':'打开右栏'
  function renderPane(side:Side){
    const right=side==='right'
    const id=panes.visible(side)
    const current=active.find(n=>n.id===id)
    const tabs=panes.tabs(side)
    const api=editors[side],boardActions=boards[side],jump=panes.jump(side)
    const tool=right?panes.tool:undefined
    const open:Go=(note,anchor)=>anchor?.pdf&&note.pdf?select(note,opposite(side),anchor,true):select(note,side,anchor)
    const savePage=(p:Partial<Note>,source?:OpenSheet)=>{if(id)patch(p,source,id)}
    const create=(folder=current?.folder||selectedFolder||leftNote?.folder||folders[0]||'我的项目',board=false,base=false,favorite=false)=>add(folder,board,base,favorite,side)
    const folder=current?.folder||selectedFolder||leftNote?.folder||folders[0]||'我的项目'
    function dropPage(e:React.DragEvent){
      const files=Array.from(e.dataTransfer.files)
      if(files.some(f=>/\.(html?|pdf)$/i.test(f.name))){
        e.preventDefault()
        e.stopPropagation()
        void importDocuments(files,folder,side)
        return
      }
      const key=e.dataTransfer.getData('application/x-sailpad-page')
      if(!key)return
      e.preventDefault()
      e.stopPropagation()
      const note=active.find(n=>n.id===key)
      if(!note)return
      const target=(e.target as Element).closest<HTMLElement>('[data-tab-id]')?.dataset.tabId
      if(target&&tabs.some(n=>n.id===key))panes.reorder(side,key,target)
      else select(note,side,undefined,true)
    }
    return <div key={side} className={'editor-pane'+(current?.board?' drawing':'')} data-pane={side} data-note={id}
      role="region" aria-label={right?'右栏':'左栏'} data-focused={side===focused}
      onPointerDownCapture={()=>{if(side!==focused)panes.focus(side)}} onFocusCapture={()=>{if(side!==focused)panes.focus(side)}}
      onDragOverCapture={e=>{
        if(Array.from(e.dataTransfer.items).some(item=>item.kind==='file'&&['application/pdf','text/html'].includes(item.type))){
          e.preventDefault()
          e.stopPropagation()
          e.dataTransfer.dropEffect='copy'
          e.currentTarget.classList.add('drop-page')
          return
        }
        if(!e.dataTransfer.types.includes('application/x-sailpad-page'))return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect='move'
        e.currentTarget.classList.add('drop-page')
      }}
      onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove('drop-page')}}
      onDropCapture={e=>{e.currentTarget.classList.remove('drop-page');dropPage(e)}}>
      <header>
        <Tabs tabs={tabs} id={id} close={n=>panes.close(side,n.id)} go={open}
          editing={editingTab} edit={setEditingTab} rename={title=>savePage({title})}
          onContextMenu={(note,x,y)=>setContextMenu({kind:'tab',side,noteId:note.id,x,y})}/>
        {tool&&<div className="utility-tab">
          {outline?<ListTree/>:<Search/>}<span>{outline?'目录与反向链接':'新标签页'}</span>
          <button title="关闭当前面板" onClick={panes.dismiss}><X/></button>
        </div>}
        <button className="new-tab" title={right?'在右侧打开或新建页面':'打开或新建页面'} onClick={()=>{
          if(right){
            if(tool==='start')document.querySelector<HTMLInputElement>('.side-search input')?.focus()
            else panes.display('start')
          }else{
            setTabPickerFolder(current?.folder||selectedFolder||folders[0]||'我的项目')
            setTabPickerOpen(true)
          }
        }}><Plus/></button>
        <div className="save-status">
          {(!right||panes.maximized)&&(failed?<button className="error" onClick={()=>show('备份与导入')}>保存失败，请导出备份</button>:
            (current||rightId)&&<small title={saving?'保存中…':'已保存到本机'}>{saving?'保存中…':<><Check/>已保存到本机</>}</small>)}
        </div>
        {right&&leftNote&&<button title={outlineLabel} aria-pressed={outline} onClick={toggleOutline}><ListTree/></button>}
        {(current||!desktop&&!right)&&<div className="popup">
          <button title="更多操作" aria-expanded={menu===side} onClick={()=>setMenu(menu===side?false:side)}><Ellipsis/></button>
          {menu===side&&<div className="menu" role="menu">
            {!desktop&&<button role="menuitem" onClick={()=>{toggleTheme();setMenu(false)}}>{theme==='dark'?<Sun/>:<Moon/>}{themeLabel}</button>}
            {current&&<>
              {!desktop&&!current.base&&!current.pdf&&!current.diagram&&<>
                <button role="menuitem" onClick={()=>{undo();setMenu(false)}}><Undo2/>{current.board?'撤销画布操作':'撤销正文编辑'}</button>
                <button role="menuitem" onClick={()=>{redo();setMenu(false)}}><Redo2/>{current.board?'重做画布操作':'重做正文编辑'}</button>
              </>}
              {!desktop&&!right&&<button role="menuitem" onClick={()=>{toggleOutline();setMenu(false)}}><ListTree/>{outlineLabel}</button>}
              <button role="menuitem" onClick={()=>{savePage({favorite:!current.favorite});setMenu(false)}}><Star className={current.favorite?'star':''}/>{current.favorite?'取消收藏':'收藏页面'}</button>
              <div className="menu-divider"/>
              {!current.pdf&&!current.diagram&&!current.board&&!current.base&&<button role="menuitem" onClick={()=>{savePage({cover:!current.cover});setMenu(false)}}><Picture/>{current.cover?'移除封面':'添加山水封面'}</button>}
              <button role="menuitem" onClick={()=>{show('移动到项目');setMenu(false)}}><FolderInput/>移动到项目</button>
              {current.pdf?<button role="menuitem" onClick={()=>{downloadPdf(current);setMenu(false)}}><Download/>导出原始 PDF</button>:current.diagram?<button role="menuitem" onClick={()=>{
                download(current.diagram!.name,current.diagram!.html)
                setMenu(false)
              }}><Download/>导出原始 HTML</button>:current.base?<button role="menuitem" onClick={()=>{show('备份与导入');setMenu(false)}}><Download/>备份全部数据</button>:current.board?<button role="menuitem" onClick={()=>{
                const links=new Set(current.board?.nodes.map(n=>n.data.noteId))
                download(titleOf(current)+'.json',JSON.stringify({format:'note-one/1',notes:[current,...active.filter(n=>links.has(n.id))]}))
                setMenu(false)
              }}><Download/>导出画布与引用笔记</button>:<button role="menuitem" onClick={()=>{
                download(titleOf(current)+'.md','# '+titleOf(current)+'\n\n'+api.current?.editor.blocksToMarkdownLossy())
                setMenu(false)
              }}><Download/>导出 Markdown</button>}
              <button role="menuitem" className="error" onClick={()=>{trash(current.id);setMenu(false)}}><Trash2/>移入回收站</button>
            </>}
          </div>}
        </div>}
        {right&&<button className="enlarge-pane" title={panes.maximized?'恢复双栏':'放大右栏'} onClick={panes.maximize}>
          {panes.maximized?<Minimize2/>:<Maximize2/>}
        </button>}
        {(right||!split)&&<button title={splitLabel+' (Ctrl+Alt+S)'} aria-label={splitLabel} aria-expanded={split} onClick={panes.toggle}><PanelRight/></button>}
      </header>
      {id&&stale.has(id)&&<button className="sync-notice" disabled={saving||failed} onClick={()=>void sync(id,true)}>此页在其他窗口有更新，点击载入最新内容</button>}
      <div className="document-frame">
      {tool==='outline'&&leftNote?<Outline pages={pages} note={leftNote}
        go={(note,anchor)=>select(note,note.id===leftNote.id?'left':'right',anchor)}/>:
        tool?<SideStart pages={pages} leftId={leftNote?.id} go={(n,at)=>select(n,'right',at,true)}
          create={()=>create()} diagram={()=>chooseHtml(folder,side)} pdf={()=>choosePdf(folder,side)} outline={()=>panes.display('outline')} cancel={panes.dismiss}/>:
        current?.pdf?<Suspense fallback={<div className="empty">正在打开 PDF…</div>}>
          <PdfView key={current.id+'-'+(revision[current.id]||0)} id={current.id} pdf={current.pdf} path={sidebarOrder.projectPaths[current.folder]} jump={jump}
            target={active.find(n=>n.id===panes.visible(opposite(side))&&!n.board&&!n.base&&!n.diagram&&!n.pdf)}
            pages={pages} cite={excerpt=>cite(current,side,excerpt)} save={pdf=>savePage({pdf})}
            follow={(note,at)=>select(note,opposite(side),at,true)} focused={side===focused}/>
        </Suspense>:
        current?.diagram?<HtmlView tabs={tabs} id={current.id} positions={scrollPositions.current} diagram={current.diagram} theme={theme} jump={jump}
          search={()=>{panes.focus(side);show('搜索笔记')}} split={panes.toggle}
          drop={files=>void importDocuments(files,folder,side)}
          activate={()=>{panes.focus(side);setMenu(false);setContextMenu(null)}}
          follow={href=>followHtml(current.folder,side,href)}/>:
        <PaneScroll id={id} key={id+'-'+(revision[id||'']||0)} positions={scrollPositions.current}>
        {current?.base?<Base owner={current} config={current.base} notes={active} save={base=>savePage({base})} update={storeNote} open={open} create={create}/>:current?.board?<Suspense fallback={<div className="empty">正在打开画布…</div>}>
          <Canvas jump={jump} theme={theme} initial={current.board} save={board=>savePage({board})} actions={boardActions} notes={active.filter(n=>!n.board&&!n.base&&!n.diagram&&!n.pdf)} open={open}/>
        </Suspense>:current?<Sheet pages={pages} go={open} jump={jump} create={title=>{
          const linked=createNote(current.folder,title)
          storeNote(linked)
          return pageOf(linked)
        }} theme={theme} note={current} patch={savePage} api={api} focusTitle={newId.current===id}/>:
          <div className="empty"><BookOpen/><p>没有打开的页面</p><button className="new" onClick={()=>create()}>新建页面</button></div>}
        </PaneScroll>}
      </div>
    </div>
  }
  return <div className={'app '+theme+' '+settings.classes+(desktop?' desktop':'')+(split?' split':'')+(hidden?' compact':'')}>
    <input ref={pdfInput} hidden type="file" accept=".pdf,application/pdf" multiple aria-label="选择 PDF" onChange={e=>{
      const target=destination.current
      const files=Array.from(e.currentTarget.files||[])
      e.currentTarget.value=''
      if(target)void importDocuments(files,target.folder,target.side)
    }}/>
    <input ref={diagramInput} hidden type="file" accept=".html,.htm" multiple aria-label="选择网页或 Archify 架构图" onChange={e=>{
      const target=destination.current
      const files=Array.from(e.currentTarget.files||[])
      e.currentTarget.value=''
      if(target)void importDocuments(files,target.folder,target.side)
    }}/>
    {desktop?<TitleBar hidden={hidden} modalOpen={!!modal} toggleSidebar={toggleSidebar} back={navigate('back')} forward={navigate('forward')} onError={notify}
      menus={{
        文件:[
          {label:'新建页面',shortcut:'Ctrl Alt N',run:()=>add()},
          {label:'新建画布',run:()=>add(undefined,true)},
          {label:'新建 Base',run:()=>add(undefined,false,true)},
          {label:'打开 PDF…',run:()=>choosePdf()},
          {label:'打开 HTML…',run:()=>chooseHtml()},
          {label:'新建项目',run:()=>show('新建项目')},
          {label:'备份与导入',run:()=>show('备份与导入')},
          {label:'设置',shortcut:'Ctrl ,',run:()=>show('设置')}
        ],
        编辑:[
          {label:'撤销',run:undo,disabled:!current||!!current.base||!!current.pdf||!!current.diagram},
          {label:'重做',run:redo,disabled:!current||!!current.base||!!current.pdf||!!current.diagram}
        ],
        视图:[
          {label:hidden?'展开侧栏':'收起侧栏',shortcut:'Ctrl \\',run:toggleSidebar},
          {label:splitLabel,shortcut:'Ctrl Alt S',run:panes.toggle},
          {label:outlineLabel,run:toggleOutline,disabled:!leftNote&&!outline},
          {label:themeLabel,run:toggleTheme}
        ],
        帮助:[{label:'快捷键',run:()=>show('快捷键')}]
      }}/>:<button className="sidebar-toggle" title={hidden?'展开侧栏':'收起侧栏'} aria-label={hidden?'展开侧栏':'收起侧栏'} aria-expanded={!hidden} onClick={toggleSidebar}>
      <PanelLeft/>
    </button>}
    <div className="sidebar" inert={hidden}><aside>
      {!desktop&&<div className="brand" aria-hidden="true" />}
      <button className="new" onClick={()=>add()}><Plus/>新建页面<kbd>Ctrl Alt N</kbd></button>
      <button onClick={()=>add(undefined,true)}><Workflow/>新建画布</button>
      <button onClick={()=>add(undefined,false,true)}><Table2/>新建 Base</button>
      <button onClick={()=>show('搜索笔记')}><Search/>搜索笔记<kbd>Ctrl K</kbd></button>
      <button onClick={()=>show('我的收藏')}><Star/>我的收藏<small>{active.filter(n=>n.favorite).length}</small></button>
      <div className="section">项目<div className="section-actions"><button title="显示或隐藏已归档项目" aria-pressed={showArchived} onClick={()=>setShowArchived(!showArchived)}><Archive/></button><button title="新建项目" onClick={()=>show('新建项目')}><Plus/></button></div></div>
      <nav onDragOver={e=>e.preventDefault()}>{folders.map((folder,i)=>{
        const open=expanded.includes(folder)
        const list=orderedNotes(folder)
        return <div key={folder} className={'group tone'+i%4+(sidebarOrder.archivedFolders.includes(folder)?' archived':'')}
          onDragOver={e=>{if(e.dataTransfer.types.includes('text/plain'))e.preventDefault()}}
          onDrop={e=>handleSidebarDrop(e,{type:'folder',folder})}>
          <div className={'folder'+(selectedFolder===folder?' selected':'')} draggable
            onDragStart={e=>{e.stopPropagation();e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','folder:'+folder);e.currentTarget.parentElement?.classList.add('dragging')}}
            onDragEnd={e=>e.currentTarget.parentElement?.classList.remove('dragging')}
            onContextMenu={e=>{e.preventDefault();setSelectedFolder(folder);setContextMenu({kind:'project',folder,x:e.clientX,y:e.clientY})}}
            onDragOver={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.parentElement?.classList.add('drop-target')}}
            onDragLeave={e=>e.currentTarget.parentElement?.classList.remove('drop-target')}
            onDrop={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.parentElement?.classList.remove('drop-target');const after=e.clientY>e.currentTarget.getBoundingClientRect().top+e.currentTarget.getBoundingClientRect().height/2;handleSidebarDrop(e,{type:'folder',folder,after})}}>
            {renameProject===folder?<input className="project-rename" autoFocus value={renameDraft} aria-label="重命名项目" onClick={e=>e.stopPropagation()} onChange={e=>setRenameDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape')setRenameProject(null)}} onBlur={e=>renameFolder(folder,e.currentTarget.value)}/>:<button aria-expanded={open} onClick={()=>{setSelectedFolder(folder);setExpanded(old=>old.includes(folder)?old.filter(f=>f!==folder):[...old,folder])}}>
              {open?<ChevronDown/>:<ChevronRight/>}{open?<FolderOpen/>:<FolderClosed/>}<span>{folder}</span>
            </button>}
            <button title={'在“'+folder+'”中新建页面'} onClick={()=>{selectProject(folder);add(folder)}}><Plus/></button>
          </div>
          <div className="folderList" inert={!open}><div>{list.map(n=>{
            const title=titleOf(n)
            const pin=n.pinnedAt?'取消置顶':'置顶'
            return <div key={n.id} draggable className={'doc-row'+(n.id===id?' current':'')+(n.pinnedAt?' pinned':'')}
              onContextMenu={e=>{e.preventDefault();setContextMenu({kind:'note',noteId:n.id,x:e.clientX,y:e.clientY})}}
              onDragStart={e=>{e.stopPropagation();e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','note:'+n.id);e.dataTransfer.setData('application/x-sailpad-page',n.id);e.currentTarget.classList.add('dragging')}}
              onDragEnd={e=>e.currentTarget.classList.remove('dragging')}
              onDragOver={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.classList.add('drop-target')}}
              onDragLeave={e=>e.currentTarget.classList.remove('drop-target')}
              onDrop={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.classList.remove('drop-target');const after=e.clientY>e.currentTarget.getBoundingClientRect().top+e.currentTarget.getBoundingClientRect().height/2;handleSidebarDrop(e,{type:'note',folder,noteId:n.id,after})}}>
              <button className={'doc '+(n.id===id?'active':'')} title={title} aria-current={n.id===id?'page':undefined} onClick={e=>e.altKey?select(n,'right',undefined,true):select(n)}>
                {pageIcon(n)}<span>{title}</span>{n.board&&<small>画布</small>}
              </button>
              <div className="doc-actions">
                <button title={pin} aria-label={pin+'「'+title+'」'} aria-pressed={!!n.pinnedAt}
                  onClick={()=>togglePin(n.id)}><Pin/></button>
                <button title="删除（移入回收站）" aria-label={'删除「'+title+'」'}
                  onClick={()=>trash(n.id)}><Trash2/></button>
              </div>
            </div>
          })}</div></div>
        </div>
      })}</nav>
      <footer>
        <button onClick={()=>show('设置')}><Settings/>设置<kbd>Ctrl ,</kbd></button>
      </footer>
    </aside></div>
    {!hidden&&<SidebarResize collapse={()=>setHidden(true)}/>}
    <main className={panes.maximized?'right-only':undefined}>
      {renderPane('left')}
      {split&&<Divider/>}
      {split&&renderPane('right')}
    </main>
    {tabPickerOpen&&<TabPicker pages={pages} folders={folders} folder={tabPickerFolder||current?.folder||selectedFolder||folders[0]||'我的项目'}
      go={(note,anchor)=>{go(note,anchor);setTabPickerOpen(false)}}
      changeFolder={setTabPickerFolder}
      create={kind=>{
        const folder=tabPickerFolder||current?.folder||selectedFolder||folders[0]||'我的项目'
        setTabPickerOpen(false)
        if(kind==='page')add(folder)
        else if(kind==='pdf')choosePdf(folder)
        else if(kind==='diagram')chooseHtml(folder,'left')
        else if(kind==='board')add(folder,true)
        else add(folder,false,true)
      }} close={()=>setTabPickerOpen(false)}/>}
    {modal==='设置'||modal==='快捷键'||modal==='本地文件夹'||modal==='备份与导入'||modal==='回收站'?
      <PreferencesDialog initial={modal} settings={settings} close={()=>show(null)}
        folders={<Folders notes={notes}/>} trash={<>
          {notes.filter(note=>note.trash).map(note=><div className="settings-trash-item" key={note.id}>
            <button className="settings-trash-note" onClick={()=>restoreNote(note)}>{pageIcon(note)}<span>{titleOf(note)}</span><small>{note.folder}</small></button>
            <button className="settings-trash-restore" title="恢复笔记" onClick={()=>restoreNote(note)}><ArchiveRestore/>恢复</button>
            <button className="settings-trash-delete" title="永久删除" onClick={()=>void permanentlyDelete(note.id)}><Trash2/>删除</button>
          </div>)}
          {!notes.some(note=>note.trash)&&<p>回收站是空的</p>}
        </>} transfer={<>
          <p>{desktop?'已设置工作区的项目笔记保存在对应文件夹中。JSON 备份包含全部笔记和回收站内容。':'笔记保存在当前浏览器。清理网站数据或更换电脑前，请先导出备份。备份包含全部笔记和回收站内容。'}</p>
          {desktop&&listener&&<div className="pref-row"><div>MCP · 127.0.0.1:{listener.port}<p>{listener.error?'正在重试 · '+listener.error:'正在监听'}</p></div></div>}
          {desktop&&<div className="backup-location"><span>自动备份位置</span><small title={backupPath}>{backupPath||'正在读取默认目录…'}</small><button onClick={()=>void chooseBackupDirectory()}><FolderOpen/>更改位置</button></div>}
          <button className="new" onClick={()=>{download('Sailpad-'+Date.now()+'.json',JSON.stringify({format:'note-one/1',notes:live.current}));show(null)}}><Download/>导出全部笔记 (.json)</button>
          <button onClick={()=>file.current?.click()}><Upload/>导入备份为副本</button>
          <input type="file" accept=".json" hidden ref={file} onChange={e=>{const f=e.target.files?.[0];if(f)void restore(f);e.target.value=''}}/>
          <ImportCSV folder={current?.folder||selectedFolder||'我的项目'} save={async note=>{
            await save(note)
            channel.current?.postMessage(note.id)
            live.current=[note,...live.current]
            setNotes(live.current)
            select(note)
            notify('已导入 CSV 表格')
          }}/>
      </>}/>:modal==='搜索笔记'?<SearchDialog pages={pages} go={go} close={()=>show(null)}/>:modal==='新建项目'?<div className="overlay project-create-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)show(null)}}>
      <section className="project-create-dialog" role="dialog" aria-modal="true" aria-label="新建项目">
        <div className="project-create-head"><div><span className="project-create-icon"><FolderOpen/></span><div><h2>新建项目</h2><p>先选择工作区，再开始整理页面</p></div></div><button title="关闭" onClick={()=>show(null)}><X/></button></div>
        <label className="project-field"><span>项目名称</span><input autoFocus value={query} placeholder="例如：嵌入式学习" onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&query.trim()&&projectWorkspacePath)createProject(query.trim(),projectWorkspacePath)}}/></label>
        <div className="workspace-field"><div className="workspace-field-head"><span>工作区</span><small>项目的本地文件夹</small></div>
          <button className="workspace-pick-button" disabled={workspaceBusy} onClick={()=>void pickNewProjectWorkspace()}><FolderOpen/>{workspaceBusy?'正在打开选择器…':projectWorkspacePath?'更换工作区':'选择工作区'}</button>
          {projectWorkspacePath?<div className="workspace-path"><FolderOpen/><span title={projectWorkspacePath}>{projectWorkspacePath}</span><button title="清除工作区" onClick={()=>setProjectWorkspacePath('')}><X/></button></div>:<div className="workspace-empty">选择一个本地文件夹作为这个项目的工作区</div>}
        </div>
        <div className="project-create-actions"><button onClick={()=>show(null)}>取消</button><button className="new" disabled={!query.trim()||!projectWorkspacePath} onClick={()=>createProject(query.trim(),projectWorkspacePath)}>创建项目</button></div>
      </section>
    </div>:modal&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)show(null)}}>
      <section role="dialog" aria-modal="true" aria-label={modal}>
        <div className="modalHead">{modal}<button title="关闭" onClick={()=>show(null)}><X/></button></div>
          {folderDialog&&<form onSubmit={e=>{
            e.preventDefault()
            if(query.trim())move(query.trim())
          }}>
            <input autoFocus placeholder="输入项目名称" value={query} onChange={e=>setQuery(e.target.value)}/>
            <button className="new" disabled={!query.trim()}>移动</button>
          </form>}
          {modal==='移动到项目'&&folders.map(f=><button key={f} onClick={()=>move(f)}><FolderClosed/>{f}</button>)}
          {modal==='项目设置'&&selectedFolder&&<>
            <p>项目内有 {active.filter(n=>n.folder===selectedFolder).length} 个页面。</p>
            <button onClick={()=>{setRenameDraft(selectedFolder);setRenameProject(selectedFolder);show(null)}}><Pencil/>重命名项目</button>
            <p>{sidebarOrder.projectPaths[selectedFolder]||'尚未设置工作区'}</p>
            <button onClick={async()=>{const path=await chooseProjectWorkspace(selectedFolder);if(path)notify('项目工作区已更新')}}><FolderOpen/>设置工作区</button>
            <button onClick={()=>{setSidebarOrder(old=>({...old,archivedFolders:old.archivedFolders.filter(x=>x!==selectedFolder)}));show(null);notify('项目已恢复')}}><Archive/>恢复项目</button>
            <button onClick={()=>{setContextMenu({kind:'project',folder:selectedFolder,x:window.innerWidth/2-100,y:window.innerHeight/2});show(null)}}><FolderCog/>打开项目操作菜单</button>
          </>}
          {results.map(n=><button key={n.id} onClick={()=>{
            if(n.trash)restoreNote(n)
            else select(n)
          }}>{pageIcon(n)}<span>{titleOf(n)}</span><small>{n.folder}</small>{n.trash&&<><ArchiveRestore/>恢复</>}</button>)}
          {!results.length&&!folderDialog&&<p>点击笔记右上角的星标即可收藏</p>}
      </section>
    </div>}
    {contextMenu?.kind==='project'&&(()=>{
      const folder=contextMenu.folder
      const pinned=sidebarOrder.pinnedFolders.includes(folder)
      const archived=sidebarOrder.archivedFolders.includes(folder)
      const workspace=sidebarOrder.projectPaths[folder]
      const close=()=>setContextMenu(null)
      return <div className="context-menu context-menu-project" style={{left:Math.max(8,Math.min(contextMenu.x,window.innerWidth-276)),top:Math.max(8,Math.min(contextMenu.y,window.innerHeight-430))}} role="menu" onPointerDown={e=>e.stopPropagation()}>
        <div className="context-menu-head"><div className="context-menu-heading"><span className="context-menu-icon"><FolderOpen/></span><span><strong>{folder}</strong><small>项目</small></span></div><button className="context-menu-close" aria-label="关闭菜单" onClick={close}><X/></button></div>
        <div className="context-menu-label">项目操作</div>
        <button onClick={()=>{selectProject(folder);setExpanded(old=>old.includes(folder)?old:[...old,folder]);add(folder);close()}}><Plus/><span>新建页面</span><kbd>Ctrl Alt N</kbd></button>
        <button onClick={()=>{selectProject(folder);setExpanded(old=>old.includes(folder)?old:[...old,folder]);close()}}><FolderOpen/><span>打开项目</span></button>
        <button onClick={()=>{close();choosePdf(folder)}}><BookOpen/><span>打开 PDF…</span></button>
        <button onClick={()=>{close();chooseHtml(folder)}}><FileCode2/><span>打开 HTML…</span></button>
        <button onClick={()=>{setRenameDraft(folder);setRenameProject(folder);close()}}><Pencil/><span>重命名项目</span></button>
        <button onClick={()=>toggleProjectPin(folder)}>{pinned?<PinOff/>:<Pin/>}<span>{pinned?'取消置顶项目':'置顶项目'}</span></button>
        <button onClick={()=>{selectProject(folder);close();show('项目设置')}}><FolderCog/><span>项目设置</span></button>
        <button onClick={()=>void openProjectDirectory(folder)}><ExternalLink/><span>{workspace?'打开项目文件夹':'设置项目工作区'}</span></button>
        {workspace&&<button onClick={()=>{void copyText(workspace,'已复制工作区路径');close()}}><Copy/><span>复制工作区路径</span></button>}
        <div className="context-separator"/>
        <button onClick={()=>archiveProject(folder)}><Archive/><span>{archived?'恢复项目':'归档项目'}</span></button>
        <button className="error" onClick={()=>removeProject(folder)}><FolderMinus/><span>移除项目</span></button>
      </div>
    })()}
    {contextMenu?.kind==='note'&&(()=>{
      const note=live.current.find(item=>item.id===contextMenu.noteId)
      if(!note)return null
      const label=note.pdf||note.diagram||note.board||note.base?kindOf(note):'页面'
      const pinned=!!note.pinnedAt
      const close=()=>setContextMenu(null)
      return <div className="context-menu context-menu-note" style={{left:Math.max(8,Math.min(contextMenu.x,window.innerWidth-276)),top:Math.max(8,Math.min(contextMenu.y,window.innerHeight-370))}} role="menu" onPointerDown={e=>e.stopPropagation()}>
        <div className="context-menu-head"><div className="context-menu-heading"><span className="context-menu-icon">{pageIcon(note)}</span><span><strong>{titleOf(note)}</strong><small>{note.folder} · {label}</small></span></div><button className="context-menu-close" aria-label="关闭菜单" onClick={close}><X/></button></div>
        <div className="context-menu-label">{label}操作</div>
        <button onClick={()=>{select(note);close()}}><ExternalLink/><span>打开{label}</span></button>
        {rightId===note.id?<button onClick={()=>{select(note,'left',undefined,true);close()}}><ArrowLeftToLine/><span>移到左栏</span></button>:
          <button onClick={()=>{select(note,'right',undefined,true);close()}}><ArrowRightToLine/><span>在右侧打开</span><kbd>Alt 点击</kbd></button>}
        <button onClick={()=>togglePin(note.id)}>{pinned?<PinOff/>:<Pin/>}<span>{pinned?'取消置顶':`置顶${label}`}</span></button>
        <button onClick={()=>{close();select(note);show('移动到项目')}}><FolderInput/><span>移动到项目</span></button>
        {note.board&&<button onClick={()=>{const links=new Set(note.board?.nodes.map(node=>node.data.noteId));download(titleOf(note)+'.json',JSON.stringify({format:'note-one/1',notes:[note,...active.filter(item=>links.has(item.id))]}));close()}}><Download/><span>导出画布与引用笔记</span></button>}
        {note.base&&<button onClick={()=>{close();show('备份与导入')}}><Download/><span>备份 Base 数据</span></button>}
        {note.pdf&&<button onClick={()=>{downloadPdf(note);close()}}><Download/><span>导出原始 PDF</span></button>}
        {note.diagram&&<button onClick={()=>{download(note.diagram!.name,note.diagram!.html);close()}}><Download/><span>导出原始 HTML</span></button>}
        {!note.pdf&&!note.diagram&&!note.board&&!note.base&&<button onClick={()=>{storeNote({...note,cover:!note.cover,updated:Date.now()});close()}}><Picture/><span>{note.cover?'移除封面':'添加封面'}</span></button>}
        {contextMenu.selectedText&&<button onClick={()=>{void copyText(contextMenu.selectedText!,'已复制选中内容');close()}}><Copy/><span>复制选中内容</span></button>}
        <button onClick={()=>{void copyText(titleOf(note),'已复制页面标题');close()}}><Copy/><span>复制页面标题</span></button>
        <div className="context-separator"/>
        <button className="error" onClick={()=>trash(note.id)}><Trash2/><span>移入回收站</span></button>
      </div>
    })()}
    {contextMenu?.kind==='tab'&&(()=>{
      const side=contextMenu.side
      const tabs=panes.tabs(side)
      const note=tabs.find(item=>item.id===contextMenu.noteId)
      if(!note)return null
      const index=tabs.findIndex(item=>item.id===note.id)
      const close=()=>setContextMenu(null)
      return <div className="context-menu context-menu-tab" style={{left:Math.max(8,Math.min(contextMenu.x,window.innerWidth-276)),top:Math.max(8,Math.min(contextMenu.y,window.innerHeight-290))}} role="menu" onPointerDown={e=>e.stopPropagation()}>
        <div className="context-menu-head"><div className="context-menu-heading"><span className="context-menu-icon">{pageIcon(note)}</span><span><strong>{titleOf(note)}</strong><small>标签页</small></span></div><button className="context-menu-close" aria-label="关闭菜单" onClick={close}><X/></button></div>
        <button onClick={()=>{select(note);close()}}><ExternalLink/><span>切换到此标签</span></button>
        <button onClick={()=>{select(note);setEditingTab(note.id);close()}}><Pencil/><span>重命名</span></button>
        <button onClick={()=>{select(note,opposite(side),undefined,true);close()}}>{side==='left'?<ArrowRightToLine/>:<ArrowLeftToLine/>}<span>{side==='left'?'移到右栏':'移到左栏'}</span></button>
        <button onClick={()=>{panes.close(side,note.id);close()}}><X/><span>关闭标签</span></button>
        <button disabled={tabs.length<2} onClick={()=>{panes.retain(side,[note.id]);select(note,side);close()}}><Copy/><span>仅保留此标签</span></button>
        <button disabled={index===tabs.length-1} onClick={()=>{panes.retain(side,tabs.slice(0,index+1).map(n=>n.id));close()}}><FolderInput/><span>关闭右侧标签</span></button>
      </div>
    })()}
    {msg&&<div className="toast" role="status">{msg}</div>}
  </div>
}
loadNotes().then(notes=>root.render(<App initial={notes}/>)).catch(()=>root.render(<p>本地数据库无法打开。请允许浏览器使用网站存储，再刷新页面。</p>))
