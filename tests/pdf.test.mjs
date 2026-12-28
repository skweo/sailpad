import test from 'node:test'
import assert from 'node:assert/strict'
import {pdfQuote,sourceLink,passages,search,remapLinks,validBoxes} from '../src/knowledge.ts'
import {mergePdfLines} from '../src/pdfLines.ts'

test('PDF citations join adjacent glyphs without filling columns, line breaks or page breaks',()=>{
  const boxes=[[1,260,99,30,102],[1,100,100,80,100],[1,180,102,65,98],
    [1,450,100,80,100],[1,100,205,90,100],[2,100,100,80,100]]
  const original=structuredClone(boxes)
  assert.deepEqual(mergePdfLines(boxes),[[1,100,99,190,102],[1,450,100,80,100],
    [1,100,205,90,100],[2,100,100,80,100]])
  assert.deepEqual(boxes,original)
})

const excerpt={text:'跨页摘录',boxes:[[4,500,9000,8000,888],[5,900,500,1000,300]]}
test('a PDF quote keeps its source through nesting and backup ID remapping',()=>{
  const block=pdfQuote('a','协议',excerpt)
  const note={body:[{type:'toggleListItem',children:[block]}]}
  assert.equal(block.content[0].content[0].text,'协议 · 第 4–5 页')
  assert.deepEqual(passages(note).map(p=>p.links),[[],['a'],[]])
  assert.equal(passages(note)[2].text,excerpt.text)
  remapLinks(note.body,new Map([['a','b']]))
  assert.deepEqual(sourceLink(block.content[0].href),{id:'b',boxes:excerpt.boxes})
  assert.deepEqual(passages({...note})[1].links,['b'])
})
test('PDF search hits carry the selected location',()=>{
  const note={pdf:{name:'manual.pdf',marks:[excerpt]},folder:'lab',id:'a'}
  const page={title:'协议',kind:'PDF',note,parts:passages(note)}
  const hits=search([page],'摘录','PDF')
  assert.deepEqual(hits.map(h=>h.part.pdf),[excerpt.boxes])
})
test('invalid locations never produce out-of-page overlays',()=>{
  for(const boxes of [[],[[0,1,1,1,1]],[[1,10000,0,30,100]],[[1,0,0,0,30]],[[1,-1,5,3,1]],[[1,0,1,2,Infinity]]])
    assert.equal(validBoxes(boxes),false)
  assert.deepEqual(sourceLink('#note-abc?pdf=2.2.3'),{id:'abc',boxes:undefined})
})
