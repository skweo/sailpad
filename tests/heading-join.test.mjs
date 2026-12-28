import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@tiptap/pm/model'
import {EditorState,TextSelection} from '@tiptap/pm/state'
import {removeBlankBeforeHeading} from '../src/editor/headingJoin.ts'

const schema=new Schema({nodes:{
  doc:{content:'blockGroup'},
  blockGroup:{content:'blockContainer+'},
  blockContainer:{attrs:{id:{default:'generated'}},content:'blockContent blockGroup?'},
  paragraph:{group:'blockContent',content:'inline*'},
  heading:{group:'blockContent',content:'inline*',attrs:{level:{default:1},isToggleable:{default:false}}},
  text:{group:'inline'}
},marks:{}})
const block=(id,type,text='',children=[])=>schema.nodes.blockContainer.create({id},[
  schema.nodes[type].create(type==='heading'?{level:1,isToggleable:children.length>0}:null,text?schema.text(text):[]),
  ...(children.length?[schema.nodes.blockGroup.create(null,children)]:[])
])
const setup=(blocks,selected=1,offset=0)=>{
  const doc=schema.node('doc',null,schema.nodes.blockGroup.create(null,blocks))
  const start=1+blocks.slice(0,selected).reduce((sum,node)=>sum+node.nodeSize,0)+2
  return EditorState.create({doc,selection:TextSelection.create(doc,start+offset)})
}

test('Delete on an empty paragraph before a foldable heading removes only the paragraph',()=>{
  const child=block('child','paragraph','Nested note')
  const heading=block('heading','heading','TCP/IP 协议',[child])
  const state=setup([block('blank','paragraph'),heading,block('tail','paragraph','Keep me')],0)
  const tr=removeBlankBeforeHeading(state,'forward')
  assert.ok(tr)
  const blocks=tr.doc.firstChild
  assert.deepEqual(Array.from({length:blocks.childCount},(_,i)=>blocks.child(i).attrs.id),['heading','tail'])
  assert.equal(blocks.child(0).firstChild.type.name,'heading')
  assert.equal(blocks.child(0).firstChild.attrs.isToggleable,true)
  assert.equal(blocks.child(0).child(1).firstChild.attrs.id,'child')
  assert.equal(tr.selection.$from.node(-1).attrs.id,'heading')
})

test('Backspace at a heading start removes only the empty paragraph before it',()=>{
  const state=setup([block('blank','paragraph'),block('heading','heading','Title')],1)
  const tr=removeBlankBeforeHeading(state,'backward')
  assert.ok(tr)
  assert.equal(tr.doc.firstChild.childCount,1)
  assert.equal(tr.doc.firstChild.firstChild.firstChild.type.name,'heading')
  assert.equal(tr.doc.firstChild.firstChild.attrs.id,'heading')
})

test('a non-empty paragraph is never swallowed when joining a heading',()=>{
  const forward=setup([block('text','paragraph','Keep this'),block('heading','heading','Title')],0,9)
  const backward=setup([block('heading','heading','Title'),block('text','paragraph','Keep this')],0)
  assert.equal(removeBlankBeforeHeading(forward,'forward'),null)
  assert.equal(removeBlankBeforeHeading(backward,'backward'),null)
})
