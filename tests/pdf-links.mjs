// Run after npm run build with the same Playwright setup as tests/mcp-sync.mjs.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import path from 'node:path'

const {chromium}=createRequire(import.meta.url)(process.env.PW_MODULE||'playwright')
const browser=await chromium.launch({executablePath:process.env.PW_BROWSER||undefined})
const dist=path.resolve('dist'),origin='http://localhost:50123'
try{
  const source=await browser.newPage()
  await source.setContent('<h1 id="contents">Contents</h1>'+
    '<div><a href="#figure">Figure 1 .................................. 2</a></div>'.repeat(24)+
    '<h1 id="figure" style="break-before:page">Figure 1</h1>See <a href="#contents">p. 1</a>.')
  const buffer=await source.pdf()
  await source.close()
  for(const colorScheme of ['dark','light']){
    const page=await browser.newPage({colorScheme})
    page.setDefaultTimeout(8000)
    await page.route('**/*',route=>{
      const url=new URL(route.request().url())
      const file=path.resolve(dist,'.'+(url.pathname==='/'?'/index.html':url.pathname))
      return url.origin===origin&&file.startsWith(dist+path.sep)&&existsSync(file)
        ?route.fulfill({path:file}):route.abort()
    })
    await page.goto(origin)
    for(const selector of ['[title="新建项目"]','aside button:has-text("搜索笔记")','button.new-tab']){
      await page.locator(selector).first().click()
      const dialog=page.locator('section[role=dialog]')
      await dialog.waitFor()
      assert.ok(await dialog.evaluate(el=>getComputedStyle(el).boxShadow!=='none'))
      if(selector!=='button.new-tab')await page.keyboard.press('Escape')
    }
    await page.locator('.tab-picker-create button:has-text("打开 PDF")').click()
    await page.getByLabel('选择 PDF').setInputFiles({name:'links.pdf',mimeType:'application/pdf',buffer})
    for(const [number,count] of [[1,24],[2,1]]){
      const links=page.locator('.pdf-scroll .page[data-page-number="'+number+'"] .linkAnnotation')
      await links.first().waitFor()
      assert.equal(await links.count(),count)
      assert.ok(await links.evaluateAll(items=>items.every(el=>{
        const style=getComputedStyle(el)
        return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.boxShadow==='none'&&style.padding==='0px'
      })),colorScheme+' PDF links must not inherit dialog styles')
      await links.first().locator('a').click()
      await page.waitForFunction(n=>document.querySelector('[aria-label="PDF 页码"]').value===String(n),3-number)
    }
    await page.close()
    console.log(colorScheme,'PDF links and dialogs passed')
  }
}finally{
  await browser.close()
}
