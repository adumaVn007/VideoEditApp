// Run node test_web.js; pure composition logic + HTML wiring (no browser required).
'use strict'
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const source=fs.readFileSync('ui/effects.js','utf8')
const context=vm.createContext({structuredClone,console})
vm.runInContext(source,context)
const run=expression=>vm.runInContext(expression,context)
assert.equal(run("JSON.stringify(editGeometry(1920,1080,editSettings({effects:{ratio:'9:16',resolution:1080}})))"),JSON.stringify({x:657,y:0,cw:606,ch:1080,ow:1080,oh:1920}))
assert.equal(run("JSON.stringify(editGeometry(320,180,editSettings({effects:{ratio:'1:1',resolution:720,zoom:120}})))"),JSON.stringify({x:85,y:15,cw:150,ch:150,ow:720,oh:720}))
assert.equal(run("JSON.stringify(editBox({x:75,y:4,w:20,h:20},720,720))"),JSON.stringify([540,28,144,144]))
const html=fs.readFileSync('ui/index.html','utf8')
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
assert.equal(ids.length,new Set(ids).size)
for(const file of ['ui/app.js','ui/editor-tools.js']){
  for(const match of fs.readFileSync(file,'utf8').matchAll(/\$\('([^']+)'\)/g)){
    assert.ok(ids.includes(match[1])||['progress'].includes(match[1]),file+' missing #'+match[1])
  }
}
for(const file of ['effects.js','browser.js','app.js','editor-tools.js'])assert.ok(html.includes('src="'+file+'?v='))
console.log('PASS: composition geometry and DOM wiring')

// Browser adapter tests use mocked network and decoder; real byte validation is
// also covered by the Python FFmpeg tests.
const web=vm.createContext({console,location:{hostname:'example.org',pathname:'/ui/'},
  URL,Blob,File,Response,AbortController,setTimeout,clearTimeout,
  Image:class{naturalWidth=160;naturalHeight=120;async decode(){}removeAttribute(){}},
  document:{createElement(){return new class extends EventTarget{
    videoWidth=160;duration=2
    set src(value){queueMicrotask(()=>this.dispatchEvent(new Event('loadedmetadata')))}
    removeAttribute(){}load(){}
  }()}},
  fetch:null
})
vm.runInContext(fs.readFileSync('ui/browser.js','utf8'),web)
const browserRun=expr=>vm.runInContext(expr,web)
async function downloadChecks(){
  assert.throws(()=>browserRun("directMediaURL('https://www.instagram.com/p/Example/?igsh=abc')"),/link trang/)
  assert.throws(()=>browserRun("directMediaURL('http://example.org/file.jpg')"),/HTTPS/)
  assert.throws(()=>browserRun("directMediaURL('https://user:secret@example.org/file.jpg')"),/HTTPS/)
  const photo=Uint8Array.from([255,216,255,10,11,12])
  web.fetch=async()=>new Response(photo,{headers:{'Content-Type':'image/jpeg'}})
  const out=await browserRun("fetchDirectMedia('https://example.org/photo.jpg',new AbortController().signal,()=>{})")
  assert.equal(out.type,'image/jpeg')
  assert.deepEqual(new Uint8Array(await out.arrayBuffer()),photo)
  const clip=Uint8Array.from([0,0,0,16,102,116,121,112,105,115,111,109])
  web.fetch=async()=>new Response(clip,{headers:{'Content-Type':'video/mp4'}})
  const movie=await browserRun("fetchDirectMedia('https://example.org/clip.mp4',new AbortController().signal,()=>{})")
  assert.equal(movie.type,'video/mp4')
  assert.deepEqual(new Uint8Array(await movie.arrayBuffer()),clip)
  web.fetch=async()=>new Response('<html>Login</html>',{headers:{'Content-Type':'text/html'}})
  await assert.rejects(browserRun("fetchDirectMedia('https://example.org/login',new AbortController().signal,()=>{})"),/trang web/)
  web.fetch=async()=>new Response('<html>Fake</html>',{headers:{'Content-Type':'image/jpeg'}})
  await assert.rejects(browserRun("fetchDirectMedia('https://example.org/fake.jpg',new AbortController().signal,()=>{})"),/hợp lệ/)
  web.fetch=async()=>new Response(photo,{headers:{'Content-Type':'image/jpeg','Content-Length':String(33*1024**2)}})
  await assert.rejects(browserRun("fetchDirectMedia('https://example.org/huge.jpg',new AbortController().signal,()=>{})"),/giới hạn/)
  web.fetch=async()=>{throw new TypeError('Failed to fetch')}
  await assert.rejects(browserRun("fetchDirectMedia('https://example.org/blocked.jpg',new AbortController().signal,()=>{})"),/CORS/)
  await assert.rejects(browserRun("fetchDirectMedia('https://example.org/blocked.jpg',AbortSignal.abort(),()=>{})"),/hủy/)
  console.log('PASS: direct-media download adapter (mock network and decoder)')
}
web.AbortSignal=AbortSignal
async function cloudChecks(){
  assert.equal(browserRun("cloudBackendURL('https://videoeditapp-test.onrender.com/')"),"https://videoeditapp-test.onrender.com")
  assert.throws(()=>browserRun("cloudBackendURL('https://evil.example/')"),/Render/)
  assert.throws(()=>browserRun("cloudBackendURL('https://videoeditapp-test.onrender.com/path')"),/Render/)
  const id='a'.repeat(48),calls=[]
  web.fetch=async(url,opts)=>{
    calls.push([url,opts])
    if(url.endsWith('/healthz'))return Response.json({ok:true,service:'videoeditapp-media',version:1})
    if(url.endsWith('/start'))return Response.json({id,busy:true},{status:202})
    if(url.endsWith('/status/'+id))return Response.json({busy:false,value:{files:[{file:'Instagram-01.jpg',kind:'image'},{file:'Instagram-02.mp4',kind:'video'}],archive:'Album.zip'}})
    throw Error('Unexpected route')
  }
  const result=await browserRun("cloudInstagram('https://videoeditapp-test.onrender.com','fixture-key-only','https://instagram.com/p/TestPost/',new AbortController().signal,()=>{},()=>{})")
  assert.equal(result.id,id);assert.equal(result.files.length,2)
  assert.equal(calls[0][1].headers.Authorization,undefined)
  assert.equal(calls[1][1].headers.Authorization,'Bearer fixture-key-only')
  assert.equal(JSON.parse(calls[1][1].body).url,'https://instagram.com/p/TestPost/')
  assert.equal(calls[2][1].headers.Authorization,'Bearer fixture-key-only')
  web.fetch=async()=>Response.json({error:'Mã truy cập backend không hợp lệ.'},{status:403})
  await assert.rejects(browserRun("cloudRequest('https://videoeditapp-test.onrender.com','/api/instagram/start','bad',{},new AbortController().signal)"),/Mã truy cập/)
  console.log('PASS: cloud Instagram API adapter (mock network)')
}
downloadChecks().then(cloudChecks).catch(err=>{console.error(err);process.exitCode=1})
