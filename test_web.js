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
