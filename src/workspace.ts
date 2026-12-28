import { BlockNoteEditor } from '@blocknote/core'
import { schema } from './editor/code'
import { local } from './local'
import type { Note } from './storage'

const editor=BlockNoteEditor.create({schema})
const marker='<!-- sailpad-note:'

function encode(value:string){
  const bytes=new TextEncoder().encode(value)
  let binary=''
  for(let start=0;start<bytes.length;start+=0x8000)binary+=String.fromCharCode(...bytes.subarray(start,start+0x8000))
  return btoa(binary)
}

function decode(value:string){
  const binary=atob(value)
  const bytes=Uint8Array.from(binary,char=>char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function safeTitle(title:string){
  return title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').slice(0,100)||'无标题笔记'
}

export function noteMarkdown(note:Note){
  const markdown=editor.blocksToMarkdownLossy(note.body).trimEnd()
  const metadata=encode(JSON.stringify({note,markdown}))
  return `${marker}${metadata} -->\n\n# ${safeTitle(note.title)}\n\n${markdown}\n`
}

export async function writeWorkspaceNote(path:string,note:Note){
  if(!path||typeof window==='undefined'||!('__TAURI_INTERNALS__' in window))return
  await local('project-note-write',{path,id:note.id,title:safeTitle(note.title),content:noteMarkdown(note)})
}

export async function removeWorkspaceNote(path:string,id:string){
  if(!path||typeof window==='undefined'||!('__TAURI_INTERNALS__' in window))return
  await local('project-note-delete',{path,id})
}

function parseWorkspaceNote(raw:string):Note|undefined{
  const content=raw.replace(/\r\n?/g,'\n')
  const match=content.match(/^<!-- sailpad-note:([A-Za-z0-9+/=]+) -->/)
  if(!match)return undefined
  try{
    const stored=JSON.parse(decode(match[1])) as {note:Note,markdown:string}
    if(!stored.note||typeof stored.note.id!=='string'||!Array.isArray(stored.note.body)||typeof stored.markdown!=='string')return undefined
    const heading=/^#\s+(.+?)\s*$/m.exec(content.slice(match[0].length))
    const bodyStart=content.indexOf('\n\n',content.indexOf(heading?.[0]||'',match[0].length))
    const markdown=bodyStart>=0?content.slice(bodyStart+2).trimEnd():''
    let note=stored.note
    const shown=heading?.[1]?.trim()
    const title=shown&&shown!==safeTitle(note.title)?shown:note.title
    if(markdown!==stored.markdown.replace(/\r\n?/g,'\n').trimEnd()){
      const body=markdown?editor.tryParseMarkdownToBlocks(markdown):[{type:'paragraph'} as const]
      note={...note,title,body,updated:Date.now()}
    }else if(title!==note.title)note={...note,title,updated:Date.now()}
    return note
  }catch{return undefined}
}

export async function readWorkspaceNote(path:string,id:string):Promise<Note|undefined>{
  if(!path||typeof window==='undefined'||!('__TAURI_INTERNALS__' in window))return undefined
  const result=await local('project-note-read',{path,id}) as {content?:string|null}
  return typeof result.content==='string'?parseWorkspaceNote(result.content):undefined
}

export async function readWorkspaceNotes(path:string):Promise<Note[]>{
  if(!path||typeof window==='undefined'||!('__TAURI_INTERNALS__' in window))return []
  const result=await local('project-notes-read',{path}) as {files?:{content?:string}[]}
  return (result.files||[]).map(file=>parseWorkspaceNote(file.content||'')).filter((note):note is Note=>!!note)
}
