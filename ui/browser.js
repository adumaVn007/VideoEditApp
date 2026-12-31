'use strict'
// Static Pages adapter. Media stays in this browser; no upload or remote API.
const webMode = !(['127.0.0.1','localhost'].includes(location.hostname) &&
  /^\/[A-Za-z0-9_-]{32}\/(?:index\.html)?$/.test(location.pathname))
const browserStore = (() => {
  let dbPromise
  function db(){
    if(!dbPromise) dbPromise=new Promise((resolve,reject)=>{
      const r=indexedDB.open('VideoEditApp-Web-v1',1)
      r.onupgradeneeded=()=>{r.result.createObjectStore('media');r.result.createObjectStore('projects')}
      r.onsuccess=()=>resolve(r.result)
      r.onerror=()=>reject(Error('Không mở được kho dữ liệu trình duyệt.'))
      r.onblocked=()=>reject(Error('Hãy đóng các tab VideoEditApp cũ rồi tải lại.'))
    })
    return dbPromise
  }
  async function op(store,mode,fn){
    const database=await db()
    return new Promise((resolve,reject)=>{
      const tx=database.transaction(store,mode)
      const req=fn(tx.objectStore(store))
      tx.oncomplete=()=>resolve(req.result)
      tx.onabort=tx.onerror=()=>reject(tx.error||Error('Không lưu được dữ liệu. Kiểm tra dung lượng trình duyệt.'))
    })
  }
  const get=(s,k)=>op(s,'readonly',o=>o.get(k))
  const put=(s,k,v)=>op(s,'readwrite',o=>o.put(v,k))
  const list=async()=>{
    const rows=await op('projects','readonly',o=>o.getAll())
    return Promise.all(rows.sort((a,b)=>b.at-a.at).map(async ({key,title,at,p})=>({key,title,at,missing:!await get('media',p.id)})))
  }
  function waitMedia(video,event,action){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(Error('Không đọc được video trong thời gian cho phép.')),15000)
      const ok=()=>finish(), bad=()=>finish(Error('Trình duyệt không đọc được định dạng video này.'))
      function finish(error){clearTimeout(timer);video.removeEventListener(event,ok);video.removeEventListener('error',bad);error?reject(error):resolve()}
      video.addEventListener(event,ok,{once:true});video.addEventListener('error',bad,{once:true})
      try{action()}catch(e){finish(e)}
    })
  }
  async function inspect(file){
    if(!(file instanceof Blob)||!file.size)throw Error('Tệp trống.')
    const url=URL.createObjectURL(file), video=document.createElement('video')
    try{
      video.preload='metadata'
      await waitMedia(video,'loadedmetadata',()=>video.src=url)
      const duration=Math.round(video.duration*1000)
      if(!video.videoWidth||!video.videoHeight||!Number.isFinite(duration)||duration<=0||duration>86400000)throw Error('Video không hợp lệ hoặc dài hơn 24 giờ.')
      const id=crypto.randomUUID()
      await put('media',id,file)
      return {id,duration,size:video.videoWidth+' × '+video.videoHeight,fps:null,audio:true}
    }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
  }
  const stamp=t=>{const pad=(n,w=2)=>String(n).padStart(w,'0');return pad(Math.floor(t/3600000))+':'+pad(Math.floor(t/60000)%60)+':'+pad(Math.floor(t/1000)%60)+','+pad(t%1000,3)}
  function srt(p){
    let i=0, content=''
    for(const c of p.cues){
      let offset=0, first=null,last=null
      for(const [a,b] of p.clips){
        const lo=Math.max(a,c.a),hi=Math.min(b,c.b)
        if(hi>lo){if(first===null)first=offset+lo-a;last=offset+hi-a}
        offset+=b-a
      }
      const text=((c.dst||'').trim()||c.src).trim()
      if(first!==null&&text)content+=(++i)+'\n'+stamp(first)+' --> '+stamp(last)+'\n'+text+'\n\n'
    }
    if(!content)throw Error('Không có phụ đề trong phần được giữ.')
    return {content}
  }
  async function api(path,data){
    if(path==='image'||path==='audio'){
      if(!(data instanceof Blob)||!data.size)throw Error('Tệp trống.')
      const url=URL.createObjectURL(data)
      try{
        if(path==='image'){if(!['image/png','image/jpeg','image/webp'].includes(data.type))throw Error('Chọn PNG, JPG hoặc WebP.');const img=new Image();img.src=url;await img.decode();if(img.width*img.height>16777216||data.size>32*1024*1024)throw Error('Ảnh quá lớn.')}
        else{const audio=new Audio();await waitMedia(audio,'loadedmetadata',()=>audio.src=url);if(!Number.isFinite(audio.duration)||audio.duration<=0)throw Error('Không đọc được nhạc.');audio.removeAttribute('src');audio.load()}
        const id=crypto.randomUUID();await put('media',id,data);return {id}
      }finally{URL.revokeObjectURL(url)}
    }
    if(path==='video')return inspect(data)
    if(path==='info')return {folder:'Bộ nhớ trình duyệt',projects:await list(),youtube:false}
    if(path==='save'){
      if(!await get('media',data.id))throw Error('Thiếu video nguồn.')
      const key=crypto.randomUUID()
      await put('projects',key,{key,title:data.title,at:Date.now()/1000,p:data})
      return {projects:await list()}
    }
    if(path==='open'){
      const row=await get('projects',data.key)
      if(!row||!await get('media',row.p.id))throw Error('Không tìm thấy video nguồn trong trình duyệt.')
      return row.p
    }
    if(path==='srt')return srt(data)
    throw Error('Chức năng này cần bản PC.')
  }
  async function mediaURL(id){
    const file=await get('media',id)
    if(!file)throw Error('Không tìm thấy video nguồn.')
    return URL.createObjectURL(file)
  }
  return {api,mediaURL,waitMedia,srt}
})()

let webCancel=null
async function renderBrowser(p,url,report){
  const duration=p.clips.reduce((n,[a,b])=>n+b-a,0)
  if(duration>600000)throw Error('Bản web chỉ xuất tối đa 10 phút mỗi lần.')
  if(p.voice!=='none'||p.cues.some(c=>c.audio))throw Error('Dự án có lồng tiếng cần xuất bằng bản PC.')
  const mime=['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm'].find(x=>window.MediaRecorder?.isTypeSupported(x))
  if(!mime||!HTMLCanvasElement.prototype.captureStream||!window.AudioContext)throw Error('Trình duyệt chưa hỗ trợ xuất WebM. Hãy dùng Chrome hoặc Edge.')
  if(document.hidden)throw Error('Hãy giữ tab hiển thị trong lúc xuất.')
  const video=document.createElement('video'), audio=new AudioContext(), canvas=document.createElement('canvas')
  let recorder,stream,animation=0,canceled=false,hidden=false,stopSegment,recordError,assets,music,musicURL
  const abort=()=>{canceled=true;video.pause();music?.pause();stopSegment?.()}
  webCancel=abort
  const visibility=()=>{if(document.hidden){hidden=true;abort()}}
  document.addEventListener('visibilitychange',visibility)
  try{
    await audio.resume()
    video.preload='auto';video.playsInline=true
    await browserStore.waitMedia(video,'loadeddata',()=>video.src=url)
    if(canceled)throw Error('Đã hủy xuất.')
    const e=editSettings(p),g=editGeometry(video.videoWidth,video.videoHeight,e)
    const scale=Math.min(1,3840/Math.max(g.ow,g.oh),2160/Math.min(g.ow,g.oh))
    canvas.width=even(g.ow*scale);canvas.height=even(g.oh*scale)
    assets=await effectImages(e)
    const ctx=canvas.getContext('2d'), dest=audio.createMediaStreamDestination(), gain=audio.createGain()
    gain.gain.value=p.original/100
    audio.createMediaElementSource(video).connect(gain).connect(dest)
    if(e.music&&e.musicVolume){
      musicURL=await effectURL(e.music.id);music=new Audio();music.loop=e.musicLoop
      await browserStore.waitMedia(music,'loadedmetadata',()=>music.src=musicURL)
      const musicGain=audio.createGain();musicGain.gain.value=e.musicVolume/100
      audio.createMediaElementSource(music).connect(musicGain).connect(dest)
    }
    stream=canvas.captureStream(30);dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t))
    const chunks=[]
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.min(16000000,Math.max(2500000,canvas.width*canvas.height*5))})
    const stopped=new Promise(resolve=>{recorder.onstop=resolve})
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
    recorder.onerror=e=>{recordError=e.error||Error('Lỗi ghi WebM.');abort()}
    let offset=0
    const paint=()=>paintComposition(ctx,video,p,assets.map)
    for(const [a,b] of p.clips){
      if(canceled)throw Error('Đã hủy xuất.')
      if(Math.abs(video.currentTime-a/1000)>.0005)await browserStore.waitMedia(video,'seeked',()=>video.currentTime=a/1000)
      if(canceled)throw Error('Đã hủy xuất.')
      paint()
      if(recorder.state==='inactive')recorder.start(1000);else recorder.resume()
      if(music&&(e.musicLoop||offset/1000<music.duration)){music.currentTime=e.musicLoop?(offset/1000)%music.duration:offset/1000;await music.play()}
      await video.play()
      await new Promise(resolve=>{
        stopSegment=resolve
        const frame=()=>{
          if(canceled||video.ended||video.currentTime*1000>=b){video.pause();resolve();return}
          paint();report(Math.min(99,Math.floor((offset+video.currentTime*1000-a)*100/duration)))
          animation=requestAnimationFrame(frame)
        }
        frame()
      })
      cancelAnimationFrame(animation);stopSegment=null;video.pause()
      if(recordError)throw recordError
      if(canceled)throw Error(hidden?'Đã hủy vì tab bị ẩn. Hãy giữ tab hiển thị.':'Đã hủy xuất.')
      recorder.pause();music?.pause();offset+=b-a
    }
    recorder.stop();await stopped
    if(recordError)throw recordError
    const blob=new Blob(chunks,{type:'video/webm'})
    if(!blob.size)throw Error('Không tạo được tệp xuất.')
    return blob
  }finally{
    music?.pause();if(musicURL?.startsWith('blob:'))URL.revokeObjectURL(musicURL);assets?.release();webCancel=null;document.removeEventListener('visibilitychange',visibility)
    cancelAnimationFrame(animation);video.pause()
    if(recorder&&recorder.state!=='inactive')recorder.stop()
    stream?.getTracks().forEach(t=>t.stop());video.removeAttribute('src');video.load()
    await audio.close()
  }
}

// GitHub Pages cannot fetch a social post's HTML. This path only downloads
// public direct media URLs whose server explicitly permits browser access.
function directMediaURL(raw){
  let url
  try{url=new URL(raw.trim())}catch{throw Error('Link không hợp lệ.')}
  if(url.protocol!=='https:'||url.username||url.password||url.port)throw Error('Chỉ hỗ trợ URL HTTPS công khai.')
  if(/(^|\.)(instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch)$/.test(url.hostname))
    throw Error('Đây là link trang xem/bài đăng, không phải link tệp trực tiếp. Instagram: dùng bản PC hoặc tải bằng chức năng chính thức của nền tảng.')
  return url.href
}
function mediaSignature(bytes){
  const text=(a,b)=>String.fromCharCode(...bytes.slice(a,b))
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return ['jpg','image/jpeg']
  if(bytes[0]===137&&text(1,4)==='PNG'&&bytes[4]===13&&bytes[5]===10)return ['png','image/png']
  if(text(0,4)==='RIFF'&&text(8,12)==='WEBP')return ['webp','image/webp']
  if(text(4,8)==='ftyp')return text(8,12)==='qt  '?['mov','video/quicktime']:['mp4','video/mp4']
  if(bytes[0]===26&&bytes[1]===69&&bytes[2]===223&&bytes[3]===163)return text(0,bytes.length).includes('webm')?['webm','video/webm']:['mkv','video/x-matroska']
  if(text(0,4)==='RIFF'&&text(8,12)==='AVI ')return ['avi','video/x-msvideo']
  if(text(0,3)==='FLV')return ['flv','video/x-flv']
  throw Error('Không nhận được tệp ảnh/video hợp lệ.')
}
async function fetchDirectMedia(raw,signal,report){
  const url=directMediaURL(raw)
  let response
  try{response=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal})}
  catch(e){if(signal.aborted)throw Error('Đã hủy tải.');throw Error('Nguồn không cho phép trình duyệt tải (CORS), link hết hạn hoặc mất mạng. Dùng bản PC hoặc chức năng tải chính thức của nền tảng.')}
  if(!response.ok)throw Error('Nguồn từ chối tải (HTTP '+response.status+').')
  const type=(response.headers.get('Content-Type')||'').split(';')[0].toLowerCase()
  if(!/^(image\/|video\/|application\/octet-stream$)/.test(type))throw Error('Link trả về trang web hoặc định dạng không hỗ trợ.')
  const cap=(type.startsWith('image/')?32:256)*1024*1024 // bound memory on mobile
  const declared=Number(response.headers.get('Content-Length')||0)
  if(declared>cap)throw Error('Tệp vượt giới hạn web ('+(cap/1024/1024)+' MiB). Dùng bản PC.')
  const reader=response.body?.getReader()
  if(!reader)throw Error('Trình duyệt không hỗ trợ tải theo luồng.')
  let total=0,chunks=[]
  try{
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      total+=value.byteLength
      if(total>cap)throw Error('Tệp vượt giới hạn bộ nhớ web.')
      chunks.push(value);report('Đã nhận '+(total/1024/1024).toFixed(1)+' MiB'+(declared?' / '+(declared/1024/1024).toFixed(1)+' MiB':''))
    }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  if(signal.aborted)throw Error('Đã hủy tải.')
  // Content-Length may describe encoded bytes, so compare only identity responses.
  const encoding=response.headers.get('Content-Encoding')
  if(!total||declared&&encoding==='identity'&&declared!==total)throw Error('Tệp trống hoặc tải bị gián đoạn.')
  const blob=new Blob(chunks);chunks=[]
  const [ext,mime]=mediaSignature(new Uint8Array(await blob.slice(0,4096).arrayBuffer()))
  if(mime.startsWith('image/')&&total>32*1024*1024)throw Error('Ảnh vượt 32 MiB.')
  const file=new File([blob],'Media-'+Date.now()+'.'+ext,{type:mime})
  const objectURL=URL.createObjectURL(file)
  let media
  try{
    if(mime.startsWith('image/')){
      media=new Image();media.src=objectURL;await media.decode()
      if(!media.naturalWidth||!media.naturalHeight)throw Error('Ảnh không hợp lệ.')
    }else{
      media=document.createElement('video');media.preload='metadata'
      await browserStore.waitMedia(media,'loadedmetadata',()=>media.src=objectURL)
      if(!media.videoWidth||!Number.isFinite(media.duration)||media.duration<=0||media.duration>86400)throw Error('Video không hợp lệ.')
    }
    if(signal.aborted)throw Error('Đã hủy tải.')
    return file
  }finally{
    if(media){media.removeAttribute('src');if(media.load)media.load()}
    URL.revokeObjectURL(objectURL)
  }
}

// Cloud Instagram service: private access code, public Instagram posts only.
// The URL is stored locally; the access code stays in the current tab session.
const DEFAULT_MEDIA_BACKEND=''
function cloudBackendURL(raw){
  let u
  try{u=new URL(raw.trim())}catch{throw Error('Nhập địa chỉ HTTPS của backend Render.')}
  const localhost=['localhost','127.0.0.1'].includes(u.hostname)&&['localhost','127.0.0.1'].includes(location.hostname)
  if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||
    !(u.protocol==='https:'&&u.hostname.endsWith('.onrender.com')&&!u.port||localhost&&u.protocol==='http:'))
    throw Error('Chỉ dùng URL gốc HTTPS của backend Render.')
  return u.origin
}
function cloudMediaConfig(){
  try{return {base:localStorage.getItem('ved-media-backend')||DEFAULT_MEDIA_BACKEND,key:sessionStorage.getItem('ved-media-access')||''}}
  catch{return {base:DEFAULT_MEDIA_BACKEND,key:''}}
}
function saveCloudMediaConfig(base,key){
  try{localStorage.setItem('ved-media-backend',base);sessionStorage.setItem('ved-media-access',key)}catch{}
}
async function cloudRequest(base,path,key,body,signal){
  const headers={}
  if(key)headers.Authorization='Bearer '+key
  if(body!==undefined)headers['Content-Type']='application/json'
  let r
  try{r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal})}
  catch(e){if(signal?.aborted)throw Error('Đã hủy tải.');throw Error('Không kết nối được backend. Kiểm tra địa chỉ hoặc chờ Render khởi động lại.')}
  let data
  try{data=await r.json()}catch{throw Error('Backend chưa sẵn sàng hoặc trả về dữ liệu không hợp lệ. Thử lại sau khoảng một phút.')}
  if(!r.ok)throw Error(data.error||'Backend trả lỗi HTTP '+r.status)
  return data
}
function cloudPause(ms,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(Error('Đã hủy tải.'))
    const abort=()=>{clearTimeout(timer);reject(Error('Đã hủy tải.'))}
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms)
    signal.addEventListener('abort',abort,{once:true})
  })
}
async function cloudInstagram(base,key,url,signal,setId,report){
  report('Đang kết nối backend (có thể mất khoảng một phút nếu máy chủ ngủ)…')
  let health
  for(let attempt=0;attempt<4;attempt++){
    try{
      health=await cloudRequest(base,'/healthz',null,undefined,signal)
      if(health.ok===true&&health.service==='videoeditapp-media'&&health.version===1)break
      throw Error('Đây không phải backend VideoEditApp.')
    }catch(e){
      if(signal.aborted||attempt===3||e.message==='Đây không phải backend VideoEditApp.')throw e
      await cloudPause(15000,signal)
    }
  }
  const started=await cloudRequest(base,'/api/instagram/start',key,{url},signal)
  if(!/^[a-f0-9]{48}$/.test(started.id||''))throw Error('Backend trả mã tác vụ không hợp lệ.')
  setId(started.id)
  while(true){
    const state=await cloudRequest(base,'/api/instagram/status/'+started.id,key,undefined,signal)
    if(state.busy){report(state.status||'Đang tải ảnh/video…');await cloudPause(1000,signal);continue}
    if(state.error)throw Error(state.error)
    if(!state.value||!Array.isArray(state.value.files)||!state.value.files.length)throw Error('Backend không trả tệp hợp lệ.')
    return {id:started.id,...state.value}
  }
}
