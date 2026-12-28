import {useEffect,useState} from 'react'
import type {Note} from './storage'
import type {Anchor} from './knowledge'
import type {Jump} from './Navigation'

export type Side='left'|'right'
type Tool='start'|'outline'
type Direction='back'|'forward'
type Group={ids:string[],id?:string,jump?:Jump,back:string[],forward:string[]}
type Layout={left:Group,right:Group,focused:Side,split:boolean,tool?:Tool,maximized?:boolean}
export const opposite=(side:Side):Side=>side==='left'?'right':'left'
const storageKey='sailpad.panes.v1'

function restore(notes:Note[]):Layout{
  const keys=new Set(notes.filter(n=>!n.trash).map(n=>n.id))
  let saved:Partial<Layout>={},legacy:string[]=[]
  try{
    saved=JSON.parse(sessionStorage.getItem(storageKey)||'{}')||{}
    legacy=JSON.parse(sessionStorage.getItem('openPages')||'[]')
  }catch{}
  const last=sessionStorage.getItem('activePage')||localStorage.getItem('current')
  function group(ids:unknown,id?:string):Group{
    const valid=[...new Set<string>(Array.isArray(ids)?ids:[])].filter(key=>keys.has(key))
    if(id&&keys.has(id)&&!valid.includes(id))valid.push(id)
    return {ids:valid,id:id&&valid.includes(id)?id:valid[0],back:[],forward:[]}
  }
  const left=saved.left?group(saved.left.ids,saved.left.id):group(legacy,last&&keys.has(last)?last:keys.values().next().value)
  left.ids.forEach(key=>keys.delete(key))
  const right=group(saved.right?.ids,saved.right?.id)
  const outline=saved.tool==='outline'||(!saved.left&&localStorage.getItem('outline')==='open')
  const split=!!saved.split||(!saved.left&&outline)
  return {left,right,split,focused:split&&saved.focused==='right'?'right':'left',
    tool:outline?'outline':saved.tool==='start'||!right.id?'start':undefined}
}

function keep(group:Group,ids:string[]):Group{
  if(group.id&&ids.includes(group.id))return {...group,ids}
  const index=group.id?group.ids.indexOf(group.id):0
  return {...group,ids,id:ids[Math.min(index,ids.length-1)],jump:undefined}
}

export function usePanes(initial:Note[],active:Note[]){
  const [layout,set]=useState(()=>restore(initial))
  const {split,focused,tool,maximized}=layout
  const visible=(side:Side)=>side==='right'&&(!split||tool)?undefined:layout[side].id
  const tabs=(side:Side)=>layout[side].ids.flatMap(key=>active.find(n=>n.id===key)??[])
  const id=visible(focused)
  useEffect(()=>{
    const persist=({id,ids}:Group)=>({id,ids})
    sessionStorage.setItem(storageKey,JSON.stringify({left:persist(layout.left),right:persist(layout.right),split,focused,tool}))
    if(id)localStorage.setItem('current',id)
  },[layout])
  // Deletion may also come from MCP or another window.
  useEffect(()=>{
    const valid=new Set(active.map(n=>n.id))
    if(![...layout.left.ids,...layout.right.ids].some(key=>!valid.has(key)))return
    set(old=>{
      const trim=(g:Group)=>keep(g,g.ids.filter(key=>valid.has(key)))
      const left=trim(old.left),right=trim(old.right)
      return {...old,left,right,tool:old.tool||(!right.id?'start':undefined)}
    })
  },[active,layout])
  function focus(side:Side){
    set(old=>old.focused===side||side==='right'&&!old.split?old:{...old,focused:side,maximized:side==='right'&&old.maximized})
  }
  function toggle(){
    set(old=>({...old,split:!old.split,focused:old.split?'left':'right',maximized:false,right:{...old.right,jump:undefined}}))
  }
  function maximize(){
    set(old=>({...old,focused:'right',maximized:!old.maximized}))
  }
  function display(tool:Tool){
    set(old=>({...old,split:true,focused:'right',tool,right:{...old.right,jump:undefined}}))
  }
  function dismiss(){
    set(old=>old.right.id?{...old,tool:undefined}:{...old,split:false,focused:'left',tool:'start',maximized:false})
  }
  function open(key:string,side:Side=focused,at?:Anchor,move=false,direction?:Direction){
    set(old=>{
      // One writable editor per document. Explicit moves transfer tab ownership.
      const other=opposite(side)
      const target=!move&&old.split&&old[other].ids.includes(key)?other:side
      const source=opposite(target)
      const from=old[source],to=old[target]
      const origin=from.ids.includes(key)?keep(from,from.ids.filter(k=>k!==key)):from
      const next={...to,id:key,ids:to.ids.includes(key)?to.ids:[...to.ids,key],jump:at?{id:key,...at}:undefined}
      if(to.id&&key!==to.id){
        const stack=direction==='back'?'forward':'back'
        next[stack]=[to.id,...to[stack]].slice(0,100)
        if(direction)next[direction]=to[direction].slice(to[direction].indexOf(key)+1)
        else next.forward=[]
      }
      return {...old,[target]:next,[source]:origin,focused:target,split:old.split||target==='right',maximized:target==='right'&&old.maximized,
        tool:target==='right'?undefined:old.tool||(!origin.id?'start':undefined)}
    })
  }
  function navigate(direction:Direction){
    const group=layout[focused]
    const key=group[direction].find(k=>k!==group.id&&active.some(n=>n.id===k)&&!layout[opposite(focused)].ids.includes(k))
    return key?()=>open(key,focused,undefined,false,direction):undefined
  }
  function retain(side:Side,ids:string[]){
    set(old=>({...old,[side]:keep(old[side],ids),tool:side==='right'&&!ids.length?'start':old.tool}))
  }
  function close(side:Side,key:string){
    retain(side,layout[side].ids.filter(k=>k!==key))
  }
  function reorder(side:Side,from:string,to:string){
    const ids=layout[side].ids.slice()
    const a=ids.indexOf(from),b=ids.indexOf(to)
    if(a<0||b<0||a===b)return
    ids.splice(a,1)
    ids.splice(b,0,from)
    retain(side,ids)
  }
  return {id,focused,split,tool,maximized,maximize,visible,tabs,focus,toggle,display,dismiss,open,navigate,retain,close,reorder,
    jump:(side:Side)=>layout[side].jump}
}
