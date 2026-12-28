import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

const {chromium}=createRequire(import.meta.url)(process.env.PW_MODULE||'playwright')
const browser=await chromium.launch({executablePath:process.env.PW_BROWSER||undefined})
const root=mkdtempSync(path.join(tmpdir(),'sailpad-sync-'))
const dist=path.resolve('dist'), origin='http://localhost:50123'
const id=crypto.randomUUID(), other=crypto.randomUUID()
const file=key=>path.join(root,key+'.md')
const raw=key=>readFileSync(file(key),'utf8')
const disk=key=>JSON.parse(Buffer.from(raw(key).split(':')[1].split(' ')[0],'base64')).note
const errors=[], commands=[], receipts=new Map()
let notes=[],lag=0,fail=false,failOnce=false
async function waitFor(fn){
  for(let i=0;i<150;i++){if(await fn())return;await delay(60)}
  throw Error('Timed out: '+fn+' '+errors.join('; '))
}
function send(op,args){
  const key=crypto.randomUUID()
  commands.push({id:key,op,args:{id,...args}})
  return key
}
const append=(content,args={})=>send('append_block',{content,...args})
const has=(note,tag)=>JSON.stringify(note.body).includes(tag)
const snapshot=(key=id)=>notes.find(n=>n.id===key)
async function open(){
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()), target=path.resolve(dist,'.'+(url.pathname==='/'?'/index.html':url.pathname))
    return url.origin===origin&&target.startsWith(dist+path.sep)&&existsSync(target)?route.fulfill({path:target}):route.abort()
  })
  await page.exposeFunction('bridge',async(cmd,{action,payload:p})=>{
    if(cmd==='mcp_bridge'){
      if(p.kind==='state')notes=p.notes
      if(p.kind==='poll')return {commands:commands.splice(0)}
      if(p.kind==='ack')receipts.set(p.id,p)
      return {ok:true}
    }
    if(action==='project-notes-read')return {files:readdirSync(root).map(name=>({content:readFileSync(path.join(root,name),'utf8')}))}
    if(action==='project-note-read')return {content:existsSync(file(p.id))?raw(p.id):null}
    if(action==='project-note-write'){
      if(lag)await delay(lag)
      if(failOnce){failOnce=false;throw Error('temporary write error')}
      if(fail)throw Error('test disk full')
      writeFileSync(file(p.id),p.content)
    }
    return {}
  })
  await page.addInitScript(key=>{
    window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
      transformCallback:()=>1,unregisterCallback:()=>{},invoke:(cmd,args)=>['local_action','mcp_bridge'].includes(cmd)?window.bridge(cmd,args):Promise.resolve(false)}
    localStorage.setItem('note-one.sidebar.order',JSON.stringify({projectPaths:{Demo:'D:/Demo'}}))
    localStorage.setItem('autoBackupEnabled','false')
    localStorage.setItem('current',key)
  },id)
  await page.goto(origin)
  await page.locator('.bn-editor').first().waitFor()
  return page
}
try{
  for(const key of [id,other]){
    const note={id:key,title:key===id?'Demo A':'Demo B',folder:'Demo',updated:Date.now(),favorite:false,cover:false,trash:false,
      body:[{id:'h',type:'heading',props:{level:2},content:'Chapter'},{id:'p',type:'paragraph',content:'Existing text'}]}
    const meta=Buffer.from(JSON.stringify({note,markdown:'sample'})).toString('base64')
    writeFileSync(file(key),'<!-- sailpad-note:'+meta+' -->\n\n# '+note.title+'\n\nsample\n')
  }
  let page=await open()
  const doc=()=>page.locator('.bn-editor').first()
  const text=()=>doc().textContent()
  const fold=()=>page.locator('.fold-switch').first().click({force:true})
  const switchTo=async title=>{
    await page.locator('.doc-row').filter({hasText:title}).first().click()
    await page.waitForFunction(t=>document.title.includes(t),title)
  }
  const first=append('FIRST')
  await waitFor(()=>snapshot()&&has(snapshot(),'FIRST')&&has(disk(id),'FIRST'))
  const before=(await text()).includes('FIRST')
  await fold()
  await waitFor(()=>disk(id).folded?.includes('h'))
  assert.deepEqual({editor:before,afterFold:has(disk(id),'FIRST')},{editor:true,afterFold:true})
  await waitFor(()=>receipts.get(first)?.saved)
  await fold()
  await waitFor(()=>!disk(id).folded?.length)
  lag=650
  failOnce=true
  const retry=append('RETRY-ON-FOLD')
  await waitFor(async()=>(await text()).includes('RETRY-ON-FOLD'))
  await fold()
  await waitFor(()=>receipts.has(retry)&&disk(id).folded?.includes('h'))
  assert.ok(has(disk(id),'RETRY-ON-FOLD'),'queued fold must retry a failed body write')
  lag=0
  await fold()
  await page.getByText('Existing text',{exact:true}).first().click()
  await page.keyboard.press('End')
  lag=65
  await page.keyboard.insertText(' LOCAL')
  const tags=Array.from({length:17},(_,i)=>'BATCH-'+String(i).padStart(2,'0'))
  const batch=tags.map((tag,i)=>append(tag,i===4?{type:'heading',level:3}:{}))
  await waitFor(()=>snapshot()&&has(snapshot(),tags[16]))
  await page.keyboard.insertText(' TYPED')
  await fold()
  await switchTo('Demo B')
  const background=append('BACKGROUND')
  await waitFor(()=>receipts.get(background)?.saved)
  assert.ok(!(await text()).includes('BACKGROUND'))
  assert.ok(batch.every(key=>receipts.get(key)?.saved))
  lag=0
  await switchTo('Demo A')
  await fold()
  assert.ok((await text()).includes('BACKGROUND'))
  const ime=await page.context().newCDPSession(page)
  await page.getByText(/Existing text/).first().click()
  await page.keyboard.press('End')
  await ime.send('Input.imeSetComposition',{text:'zhong',selectionStart:5,selectionEnd:5})
  const composing=append('DURING-IME')
  const stale=send('update_note',{content:'STALE',expectedUpdated:0})
  await delay(850)
  await ime.send('Input.insertText',{text:'中文'})
  await waitFor(()=>receipts.get(composing)?.saved)
  assert.equal(receipts.get(stale)?.saved,false)
  const moved=send('move_block',{fromIndex:2,toIndex:1})
  const linked=send('link_notes',{targetId:other})
  await waitFor(()=>receipts.get(moved)?.saved&&receipts.get(linked)?.saved)
  assert.ok((await text()).includes('[[Demo B]]'))
  assert.ok(has(disk(other),'[[Demo A]]'))
  const heading=disk(id).body.find(b=>has({body:[b]},tags[4]))
  assert.ok(heading.id)
  await page.locator('.fold-switch').nth(1).click({force:true})
  await waitFor(()=>disk(id).folded?.includes(heading.id))
  await page.context().close()
  notes=[]
  page=await open()
  await waitFor(()=>snapshot()&&has(snapshot(),'DURING-IME'))
  assert.equal(await page.locator('.fold-switch').nth(1).getAttribute('aria-expanded'),'false')
  assert.ok(has({body:[disk(id).body[1]]},'FIRST'))
  for(const tag of ['FIRST',...tags,'LOCAL','TYPED','中文','DURING-IME','BACKGROUND']){
    for(const value of [await text(),JSON.stringify(snapshot().body),JSON.stringify(disk(id).body),raw(id).split('-->')[1]]){
      assert.equal(value.split(tag).length-1,1,'missing or duplicated '+tag)
    }
  }
  const left=page.locator('[data-pane=left]'),right=page.locator('[data-pane=right]')
  const sideButton=page.getByRole('button',{name:'打开右栏',exact:true})
  await sideButton.click()
  const search=right.getByRole('textbox',{name:'在右侧打开页面'})
  await search.fill('Demo B')
  await search.press('Enter')
  await right.locator('.bn-editor').waitFor()
  const typeIn=async (pane,value)=>{
    await pane.getByText(/Existing text/).first().click({position:{x:14,y:12}})
    await page.keyboard.press('End')
    await page.keyboard.insertText(value)
  }
  lag=80
  await typeIn(right,' RIGHT-ONLY')
  await typeIn(left,' LEFT-ONLY')
  const sideChange=append('MCP-RIGHT',{id:other})
  const mainChange=append('MCP-LEFT')
  await waitFor(()=>receipts.get(sideChange)?.saved&&receipts.get(mainChange)?.saved)
  for(const [key,pane,own,foreign] of [[id,left,'LEFT','RIGHT'],[other,right,'RIGHT','LEFT']]){
    const body=await pane.locator('.bn-editor').first().textContent()
    for(const view of [body,JSON.stringify(disk(key).body)]){
      assert.ok(view.includes(own+'-ONLY')&&view.includes('MCP-'+own),view)
      assert.ok(!view.includes(foreign+'-ONLY')&&!view.includes('MCP-'+foreign),view)
    }
  }
  lag=0
  await right.locator('.fold-switch').first().click({force:true})
  await waitFor(()=>disk(other).folded?.includes('h'))
  assert.ok(has(disk(other),'MCP-RIGHT'))
  assert.ok(!disk(id).folded?.includes('h'))
  await right.locator('.fold-switch').first().click({force:true})
  await waitFor(()=>!disk(other).folded?.includes('h'))
  await right.locator('.new-tab').click()
  await right.getByRole('button',{name:'目录与反向链接',exact:true}).click()
  assert.match(await right.locator('.outline').innerText(),/反向链接 · 1/)
  await right.locator('.outline button').filter({hasText:'Chapter'}).first().click()
  await page.waitForFunction(()=>document.activeElement?.closest('[data-pane=left]'))
  await right.locator('.page-tabs [role=tab]').first().click()
  assert.match(await right.locator('.bn-editor').first().textContent(),/MCP-RIGHT/)
  const divider=page.locator('.pane-divider')
  await right.locator('[title="放大右栏"]').click()
  assert.equal(await left.isVisible(),false)
  await right.locator('[title="恢复双栏"]').click()
  assert.equal(await left.isVisible(),true)
  await divider.press('ArrowLeft')
  const ratio=await divider.getAttribute('aria-valuenow')
  await page.reload()
  await right.locator('.bn-editor').waitFor()
  assert.equal(await divider.getAttribute('aria-valuenow'),ratio)
  assert.match(await text(),/MCP-LEFT/)
  assert.match(await right.locator('.bn-editor').first().textContent(),/MCP-RIGHT/)
  await right.locator('.new-tab').click()
  await right.getByRole('button',{name:'新建笔记',exact:true}).click()
  await right.locator('.title').fill('Third page')
  assert.equal(await right.locator('[role=tab]').count(),2)
  await right.getByRole('tab',{name:'Third page'}).dragTo(left.locator('header'))
  await left.getByRole('tab',{name:'Third page'}).waitFor()
  assert.equal(await right.locator('[role=tab]').count(),1)
  await left.getByRole('tab',{name:'Demo A'}).click()
  await left.getByRole('tab',{name:'Third page'}).click({button:'right'})
  await page.getByText('移到右栏',{exact:true}).click()
  await right.getByRole('tab',{name:'Third page',selected:true}).waitFor()
  await page.locator('.doc-row .doc').filter({hasText:'Demo B'}).click({modifiers:['Alt']})
  await right.getByRole('tab',{name:'Demo B',selected:true}).waitFor()
  assert.match(await text(),/MCP-LEFT/)
  await right.getByRole('button',{name:'收起右栏'}).click()
  assert.equal(await page.locator('article').count(),1)
  await page.keyboard.press('Control+Alt+s')
  await right.locator('.bn-editor').waitFor()
  assert.match(await right.locator('.bn-editor').first().textContent(),/MCP-RIGHT/)
  await right.getByRole('button',{name:'收起右栏'}).click()
  await waitFor(()=>snapshot()&&has(snapshot(),'MCP-LEFT'))
  console.log('PASS split editing / simultaneous MCP / fold / outline / tabs / reload / cross-pane drag')
  const update=send('update_note',{content:'REPLACEMENT'})
  await waitFor(()=>receipts.get(update)?.saved)
  assert.equal(await text(),'REPLACEMENT')
  fail=true
  const refused=append('RETRY')
  await waitFor(()=>receipts.has(refused))
  assert.equal(receipts.get(refused).saved,false)
  assert.ok(!has(disk(id),'RETRY'))
  fail=false
  await page.locator('.title').fill('Retry save')
  await waitFor(()=>has(disk(id),'RETRY'))
  assert.deepEqual(errors,[])
  console.log('PASS editor / fold / 17 appends / typing / switch / IME / move / links / restart / update / failed save')
}finally{
  await browser.close()
  rmSync(root,{recursive:true,force:true})
}
