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
