import test from 'node:test'
import assert from 'node:assert/strict'
import {intersectingBlockIds,caretCoords,shouldStartMarqueeFromEditor} from '../src/editor/selection.ts'

test('marquee over nested rows selects the child instead of its large parent',()=>{
  const rows=[
    {id:'parent',rect:{left:100,right:1400,top:36,bottom:70}},
    {id:'child-1',rect:{left:140,right:1400,top:104,bottom:134}},
    {id:'child-2',rect:{left:140,right:1400,top:154,bottom:184}},
    {id:'child-3',rect:{left:140,right:1400,top:204,bottom:234}}
  ]
  assert.deepEqual(intersectingBlockIds(rows,{left:1177,right:1481,top:160,bottom:190}),['child-2'])
})

test('marquee can start in blank editor space but text and empty paragraphs stay editable',()=>{
  const text=[{left:100,right:310,top:100,bottom:130}]
  assert.equal(shouldStartMarqueeFromEditor(text,500,115),true)
  assert.equal(shouldStartMarqueeFromEditor(text,200,115),false)
  assert.equal(shouldStartMarqueeFromEditor([],500,115),false)
})

test('blank clicks stay inside the inline element and preserve the visual line',()=>{
  const inline={left:100,right:310,top:100,bottom:148}
  assert.deepEqual(caretCoords(inline,500,112),{left:309,top:112})
  assert.deepEqual(caretCoords(inline,500,136),{left:309,top:136})
  assert.deepEqual(caretCoords(inline,60,97),{left:101,top:101})
  assert.deepEqual(caretCoords(inline,240,151),{left:240,top:147})
})
