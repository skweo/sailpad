import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {localAPI} from '../server/local.cjs'

test('MCP tool waits for application receipt, reports failed writes and never resubmits',async t=>{
  const api=localAPI()
  const server=createServer((req,res)=>api(req,res,()=>res.end()))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const post=async payload=>{
    const response=await fetch(origin+'/local/mcp',{method:'POST',headers:{origin,'content-type':'application/json','x-note-one':'desktop'},body:JSON.stringify(payload)})
    assert.ok(response.ok)
    return response.json()
  }
  const client=new Client({name:'test',version:'1'})
  t.after(async()=>{await client.close();server.close()})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp/server.mjs'],env:{NOTE_ONE_URL:origin}}))
  await post({kind:'state',format:'note-one/1',notes:[{id:'a',updated:42}]})
  for(const saved of [true,false]){
    let returned=false
    const result=client.callTool({name:'update_note',arguments:{id:'a',content:'new'}}).then(r=>{returned=true;return r})
    let command
    for(let i=0;i<100&&!command;i++){
      await delay(20)
      command=(await post({kind:'poll'})).commands[0]
    }
    assert.equal(command?.expectedUpdated,42)
    await delay(250)
    assert.equal(returned,false)
    await post({kind:'ack',id:command.id,saved,error:saved?undefined:'write failed'})
    const response=await result
    if(saved)assert.deepEqual(JSON.parse(response.content[0].text),{id:'a',commandId:command.id,queued:false,saved:true})
    else{
      assert.equal(response.isError,true)
      assert.equal(response.content[0].text,'write failed')
    }
    assert.deepEqual((await post({kind:'poll'})).commands,[])
  }
})
