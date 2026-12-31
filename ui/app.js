'use strict'
const $=id=>document.getElementById(id), el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
const icons={
  photo:'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3M12 8a4 4 0 1 0 .01 0M17 7h.2',
  help:'M12 2a10 10 0 1 0 .01 0 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17v.1',
  folder:'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2zM3 10h18',
  save:'M4 3h13l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8',
  export:'M4 14v6h16v-6M12 15V3m-5 5 5-5 5 5',
  film:'M3 3h18v18H3zM7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M7 12h10',
  trend:'M2 18l7-7 4 4 9-10m-7 0h7v7',
  import:'M3 13v7h18v-7M12 3v12m-5-5 5 5 5-5',download:'M4 20h16M12 3v12m-5-5 5 5 5-5',
  shield:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6zM8 12l3 3 5-6',
  spark:'M10 4Q10 13 2 13q8 0 8 9 0-9 8-9-8 0-8-9M19 2v6M16 5h6',
  search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',screen:'M2 4h20v14H2zM8 21h8',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  plus:'M12 4v16M4 12h16', prev:'M5 5v14M19 5 9 12l10 7z',next:'M19 5v14M5 5l10 7-10 7z',
  play:'M6 4l13 8-13 8z',pause:'M8 5v14M16 5v14',
  sub:'M2 4h20v16H2zM6 12h5m3 0h4M6 16h2m3 0h7',
  mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6',
  wave:'M2 10v4M6 6v12M10 3v18M14 8v8M18 5v14M22 10v4',
  arrow:'M3 12h18m-6-6 6 6-6 6',undo:'M9 5l-6 6 6 6m-6-6h12q6 0 6 8',
  redo:'M15 5l6 6-6 6m6-6H9q-6 0-6 8',
  split:'M4 4h4v16H4zM16 4h4v16h-4zM12 2v4m0 4v4m0 4v4',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  time:'M12 2a10 10 0 1 0 .01 0M12 6v6l4 3',x:'M5 5l14 14M5 19 19 5'
}
function icon(name){
  const n=document.createElementNS('http://www.w3.org/2000/svg','svg')
  n.setAttribute('viewBox','0 0 24 24');n.classList.add('ico')
  n.innerHTML='<path stroke="currentColor" stroke-width="1.8" fill="'+(name==='play'?'currentColor':'none')+'" stroke-linejoin="round" stroke-linecap="round" d="'+icons[name]+'"/>'
  return n
}
document.querySelectorAll('[data-i]').forEach(n=>n.prepend(icon(n.dataset.i)))
function btn(text,fn,cls='',i='',tip=''){
  const b=el('button',text,cls);if(i)b.prepend(icon(i));b.onclick=fn;b.title=tip;return b
}
const v=$('video'),modal=$('modal'),content=$('content'),copy=structuredClone
let p=null,historyBack=[],historyNext=[],selected=0,dirty=false,toastTimer,info,thumbnail='',working=false,voiceIndex=0,clock=0
async function api(path,data={}){
  if(webMode)return browserStore.api(path,data)
  const r=await fetch(path,{method:'POST',headers:{'X-VideoEdit':'1'},body:data instanceof File?data:JSON.stringify(data)})
  const value=await r.json()
  if(!r.ok)throw Error(value.error||'Lỗi kết nối')
  return value
}
function toast(msg){
  clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=false
  toastTimer=setTimeout(()=>$('toast').hidden=true,6500)
}
window.onunhandledrejection=e=>{e.preventDefault();toast(e.reason.message||String(e.reason))}
window.onbeforeunload=e=>{if(dirty||working){e.preventDefault();e.returnValue=''}}
function dialog(title,...nodes){
  content.replaceChildren(el('h2',title),...nodes)
  $('close').hidden=working
  if(!modal.open)modal.showModal()
}
$('close').onclick=()=>modal.close()
modal.onclose=()=>{if(!modal.open)content.replaceChildren()}
modal.oncancel=e=>{if(working)e.preventDefault()}
function progress(title,msg,cancel){
  working=true;v.pause()
  const line=el('p',msg);line.id='progress'
  const bar=el('progress',undefined,'progress')
  dialog(title,line,bar,...(cancel?[btn('Hủy tác vụ',cancel)]:[]))
}
function done(){working=false;modal.close()}
function tabs(first,second,a,b){
  for(const id of [first,second])$(id).onclick=()=>{
    $(a).hidden=id!==first;$(b).hidden=id!==second
    $(first).classList.toggle('on',id===first);$(second).classList.toggle('on',id===second)
  }
}
tabs('libraryTab','trendTab','library','trends');
for(const [tab,section] of [['subTab','subs'],['voiceTab','voices'],['effectsTab','effects']])$(tab).onclick=()=>{for(const [a,b] of [['subTab','subs'],['voiceTab','voices'],['effectsTab','effects']]){$(a).classList.toggle('on',a===tab);$(b).hidden=b!==section}if(tab!=='effectsTab'&&typeof cancelMaskSelection==='function')cancelMaskSelection();if(typeof refreshEffectPreview==='function')refreshEffectPreview()}
const fmt=val=>{
  const n=Math.max(0,Math.round(val)), f=x=>String(Math.floor(x)).padStart(2,'0')
  return (n>=3600000?f(n/3600000)+':':'')+f(n/60000%60)+':'+f(n/1000%60)+'.'+String(n%1000).padStart(3,'0')
}
function timelineLength(){return p?p.clips.reduce((total,[a,b])=>total+b-a,0):0}
function projectTime(t){
  let pos=0
  for(const [a,b] of p.clips){if(t<=a)return pos;if(t<b)return pos+t-a;pos+=b-a}
  return pos
}
function sourceTime(t){
  for(const [a,b] of p.clips){if(t<b-a)return a+t;t-=b-a}
  return p.clips.at(-1)[1]
}
function buttons(){
  document.querySelectorAll('.need').forEach(n=>{n.disabled=!p;n.title=p?(n.dataset.tip||''):'Nhập video trước'})
  $('undo').disabled=!historyBack.length;$('redo').disabled=!historyNext.length
  $('undo').title=historyBack.length?'Hoàn tác (Ctrl+Z)':'Chưa có thao tác để hoàn tác'
  $('redo').title=historyNext.length?'Làm lại (Ctrl+Y)':'Chưa có thao tác để làm lại'
  $('remove').disabled=!p||p.clips.length<2
  if($('remove').disabled)$('remove').title='Cần ít nhất hai đoạn để xóa'
  $('translate').disabled=!p?.cues.some(c=>c.src.trim())
  if($('translate').disabled)$('translate').title='Cần lời gốc để dịch'
  $('originalSrt').disabled=!p?.cues.some(c=>projectTime(c.a)<projectTime(c.b)&&c.src.trim())
  $('download').disabled=!p?.cues.some(c=>projectTime(c.a)<projectTime(c.b)&&(c.src.trim()||(c.dst||'').trim()))
  if($('download').disabled)$('download').title='Chưa có phụ đề trong các đoạn được giữ'
  $('asr').disabled=!p?.audio
  if(p&&!p.audio)$('asr').title='Video không có tiếng'
  $('original').disabled=!p?.audio
  if(p&&!p.audio)$('original').title='Video không có tiếng'
  $('voiceExport').disabled=!p||webMode||!p.dub||!p.cues.some(c=>projectTime(c.b)>projectTime(c.a)&&(c.audio||p.voice!=='none'&&(c.dst?.trim()||c.src?.trim())))
  if(webMode)for(const id of ['voiceExport','mergeVideos','batchRender','asr','translate','voice','dub','mix','search','provider','query']){const n=$(id);n.disabled=true;n.title='Chức năng này cần bản PC.'}
}
document.querySelectorAll('.need').forEach(n=>n.dataset.tip=n.title)
function remember(){
  historyBack.push(copy(p));if(historyBack.length>80)historyBack.shift()
  historyNext=[];dirty=true
}
function change(func,reset=true){
  remember();func();if(reset)draw();else{buttons();tracks();updateClock()}
}
function restore(from,to){
  if(!from.length)return
  v.pause();to.push(p);p=from.pop();dirty=true;selected=Math.min(selected,p.clips.length-1);draw();seek(Math.min(clock,timelineLength()))
}
$('undo').onclick=()=>restore(historyBack,historyNext)
$('redo').onclick=()=>restore(historyNext,historyBack)
function seek(t){
  if(!p)return
  clock=Math.max(0,Math.min(timelineLength(),Math.round(t)))
  const src=sourceTime(clock)
  selected=p.clips.findIndex(([a,b])=>src>=a&&src<b)
  if(selected<0)selected=p.clips.length-1
  // The end of a clip is exclusive. Do not show the first removed frame.
  if(v.readyState)v.currentTime=(clock===timelineLength()?Math.max(p.clips.at(-1)[0],src-1):src)/1000
  tracks();updateClock()
}
function updateClock(){
  $('clock').textContent=fmt(clock);$('duration').textContent=' / '+fmt(timelineLength())
  $('needle').style.left=(timelineLength()?100*clock/timelineLength():0)+'%'
  if(!p)return
  const t=sourceTime(clock),active=p.cues.findIndex(c=>c.a<=t&&t<c.b)
  const c=p.cues[active]
  $('caption').textContent=c?((c.dst||'').trim()||c.src):''
  $('caption').hidden=!c||!p.burn||clock===timelineLength()
  if(typeof refreshEffectPreview==='function')refreshEffectPreview()
  document.querySelectorAll('.cue').forEach((n,i)=>n.classList.toggle('active',i===active))
}
function tick(){
  if(v.paused||!p)return
  const src=Math.round(v.currentTime*1000)
  if(!v.seeking&&src>=p.clips[selected][1]){
    if(selected+1===p.clips.length){v.pause();seek(timelineLength());return}
    selected++;v.currentTime=p.clips[selected][0]/1000;tracks()
  }
  clock=projectTime(Math.round(v.currentTime*1000));updateClock()
  requestAnimationFrame(tick)
}
v.onplay=()=>{$('play').replaceChildren(icon('pause'));tick()}
v.onpause=()=>{$('play').replaceChildren(icon('play'))}
v.onended=()=>seek(timelineLength())
$('play').onclick=async()=>{
  if(!v.paused)return v.pause()
  if(clock>=timelineLength()-1)seek(0)
  try{await v.play()}catch{toast('Trình phát chưa hỗ trợ định dạng này. Dùng Xuất video để chuyển sang MP4.')}
}
$('prev').onclick=()=>seek(clock-1000);$('next').onclick=()=>seek(clock+1000)
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('screen').requestFullscreen()
$('lanes').onpointerdown=e=>{
  if(!p)return
  const box=$('lanes').getBoundingClientRect()
  v.pause()
  const scrub=evt=>seek((evt.clientX-box.left)/box.width*timelineLength())
  scrub(e);$('lanes').setPointerCapture(e.pointerId)
  $('lanes').onpointermove=scrub
}
$('lanes').onlostpointercapture=()=>{$('lanes').onpointermove=null}
$('split').onclick=()=>{
  v.pause()
  const src=sourceTime(clock),[a,b]=p.clips[selected]
  if(src-a<80||b-src<80)return toast('Đặt vạch cắt cách mỗi đầu đoạn ít nhất 0,08 giây.')
  if(p.clips.length>=150)return toast('Tối đa 150 đoạn.')
  change(()=>{p.clips.splice(selected,1,[a,src],[src,b]);selected++},false)
}
$('remove').onclick=()=>{
  v.pause()
  const pos=projectTime(p.clips[selected][0])
  change(()=>p.clips.splice(selected,1));seek(pos)
}
function block(lane,start,end,text,cls=''){
  if(end<=start)return
  const item=el('div',undefined,'block '+cls)
  item.style.left=100*start/timelineLength()+'%';item.style.width=100*(end-start)/timelineLength()+'%'
  item.append(el('span',text));item.title=text
  if(lane==='clips'&&thumbnail)item.style.backgroundImage='url('+thumbnail+')'
  $(lane).append(item)
}
function tracks(){
  for(const name of ['ticks','clips','texts','sounds'])$(name).replaceChildren()
  for(let i=0;i<10;i++){
    const n=el('span',fmt((timelineLength()||30000)*i/10).split('.')[0])
    n.style.left=i*10+'%';$('ticks').append(n)
  }
  if(!p)return
  p.clips.forEach(([a,b],i)=>block('clips',projectTime(a),projectTime(b),(i+1)+' · '+p.name,'film '+(selected===i?'selected':'')))
  for(const c of p.cues){
    const a=projectTime(c.a),b=projectTime(c.b)
    block('texts',a,b,c.dst||c.src)
    if(c.audio||p.voice!=='none')block('sounds',a,b,c.audio?'Bản thu':'AI · '+(c.dst||c.src))
  }
}
function draw(){
  buttons();tracks()
  $('splash').hidden=!!p;v.hidden=!p
  $('total').textContent=p?'1':'0'
  if(p){
    $('title').value=p.title
    $('resolution').textContent=[p.size,p.fps&&p.fps+' fps'].filter(Boolean).join(' · ')
    for(const id of ['target','voice','original','dub'])$(id).value=p[id]
    $('burn').checked=p.burn
    v.volume=p.original/100
  }
  for(const id of ['original','dub'])$(id+'Val').textContent=$(id).value+'%'
  cues();updateClock();if(typeof drawEffectFields==='function')drawEffectFields()
}
async function mount(next,saved=false){
  if(typeof cancelMaskSelection==='function')cancelMaskSelection()
  const source=webMode?await browserStore.mediaURL(next.id):'media/'+next.id
  const old=v.src
  p=next;dirty=!saved;historyNext=[];historyBack=[];clock=selected=0;thumbnail=''
  $('asset').replaceChildren(el('b',p.name),el('small',fmt(p.duration)+' · '+(webMode?'Âm thanh tùy nguồn':p.audio?'Có tiếng':'Không có tiếng')))
  v.pause();v.src=source
  if(webMode&&old.startsWith('blob:'))URL.revokeObjectURL(old)
  v.onloadedmetadata=()=>seek(clock)
  v.onloadeddata=()=>{
    const can=el('canvas',undefined,'thumb')
    can.width=336;can.height=Math.round(336*v.videoHeight/v.videoWidth)
    if(can.height<=4096){
      can.getContext('2d').drawImage(v,0,0,can.width,can.height)
      thumbnail=can.toDataURL('image/jpeg',.75);$('asset').prepend(can);tracks()
    }
  }
  v.onerror=()=>toast('Không xem trực tiếp được codec này. Thử xuất MP4 hoặc nhập MP4 H.264.')
  $('libraryTab').click();draw()
}
function replaceOK(){return !dirty||confirm('Mở dự án khác và bỏ các thay đổi chưa lưu?')}
async function upload(file){
  if(!file||working||!replaceOK())return
  progress('Nhập video','Đang sao chép và kiểm tra tệp trên máy…')
  try{
    const meta=await api('video',file)
    await mount({...meta,title:(!p&&$('title').value.trim())||file.name.replace(/\.[^.]+$/,''),name:file.name,clips:[[0,meta.duration]],cues:[],target:'vi',voice:'none',original:100,dub:90,burn:true})
  }finally{done()}
}
$('file').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
$('pick').onclick=$('add').onclick=()=>$('file').click()
window.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')}
window.ondragleave=()=>document.body.classList.remove('drag')
window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');if(!modal.open)upload(e.dataTransfer.files[0])}
$('title').onchange=()=>{if(p)change(()=>p.title=$('title').value.trim()||p.name)}
$('save').onclick=async()=>{
  const snapshot=copy(p);info.projects=(await api('save',snapshot)).projects;if(JSON.stringify(p)===JSON.stringify(snapshot))dirty=false;toast(webMode?'Đã lưu một phiên bản trong trình duyệt.':'Đã lưu một phiên bản mới trong Projects.')
}
$('open').onclick=async()=>{
  info=await api('info')
  const rows=info.projects.map(x=>{
    const b=btn(x.title,async()=>{
      if(!replaceOK())return
      try{const next=await api('open',{key:x.key});modal.close();await mount(next,true)}
      catch(e){modal.close();toast(e.message)}
    },'list')
    b.append(el('small',new Date(x.at*1000).toLocaleString('vi-VN')+(x.missing?' · Thiếu video gốc':'')))
    return b
  })
  dialog('Bản đã lưu',...(rows.length?rows:[el('p','Nhập video và bấm Lưu để tạo phiên bản đầu tiên.')]))
}
for(const id of ['original','dub','target','voice','burn']){
  const n=$(id)
  n.onchange=()=>change(()=>{
    p[id]=id==='burn'?n.checked:n.type==='range'?+n.value:n.value
    if(id==='voice'&&p.voice!=='none'&&p.original===100){p.original=20;toast('Đã hạ tiếng gốc xuống 20%. Bạn có thể chỉnh lại.')}
  })
  if(n.type==='range')n.oninput=()=>{$(id+'Val').textContent=n.value+'%';if(id==='original')v.volume=n.value/100}
}
function cues(){
  const box=$('cues');box.replaceChildren()
  $('cuesTitle').textContent='Danh sách câu'+(p?.cues.length?' · '+p.cues.length:'')
  if(!p?.cues.length){
    const empty=el('div',undefined,'empty')
    empty.append(icon('sub'),el('b','Chưa có phụ đề'),el('small','Nhận diện lời thoại, nhập SRT hoặc thêm câu tại vạch thời gian.'))
    box.append(empty);return
  }
  box.append(el('small','Mốc trong video gốc · đơn vị giây'))
  p.cues.forEach((c,i)=>{
    const card=el('div',undefined,'cue'),line=el('div',undefined,'row')
    const active=projectTime(c.a)<projectTime(c.b)
    const jump=btn(String(i+1),()=>{v.pause();seek(projectTime(c.a))},'link','','Tới câu này')
    jump.disabled=!active
    line.append(jump)
    for(const key of ['a','b']){
      const t=el('input');t.type='number';t.step='0.001';t.min=0;t.value=c[key]/1000;t.title=key==='a'?'Bắt đầu':'Kết thúc'
      t.onchange=()=>{
        const n=Math.round(t.valueAsNumber*1000)
        const lo=key==='a'?(p.cues[i-1]?.b??0):c.a+1,hi=key==='a'?c.b-1:(p.cues[i+1]?.a??p.duration)
        if(!Number.isInteger(n)||n<lo||n>hi){t.value=c[key]/1000;return toast('Mốc phải nằm trong video và không chồng câu khác.')}
        change(()=>c[key]=n)
      }
      line.append(t)
    }
    const mic=btn('',()=>{
      if(c.audio){if(confirm('Gỡ bản thu của câu này?'))change(()=>delete c.audio);return}
      voiceIndex=i;$('audiofile').click()
    },c.audio?'withaudio':'','mic',c.audio?'Gỡ bản thu':'Gắn tệp thu âm')
    if(webMode){mic.disabled=true;mic.title='Cần bản PC.'}
    line.append(mic,btn('',()=>change(()=>p.cues.splice(i,1)),'','x','Xóa câu'))
    card.append(line)
    if(!active)card.append(el('small','Nằm trong đoạn đã xóa'))
    for(const key of ['src','dst']){
      const field=el('textarea');field.value=c[key];field.placeholder=key==='src'?'Lời gốc':'Bản dịch / lời đọc';field.maxLength=3000
      field.onchange=()=>change(()=>c[key]=field.value,false)
      card.append(field)
    }
    box.append(card)
  })
}
$('newCue').onclick=()=>{
  v.pause()
  const a=sourceTime(clock)
  if(p.cues.some(c=>c.a<=a&&a<c.b)||a>=p.duration)return toast('Đặt vạch vào phần chưa có lời thoại.')
  const b=Math.min(p.duration,a+3000,p.cues.find(c=>c.a>a)?.a??p.duration)
  const item={a,b,src:'',dst:''}
  change(()=>{p.cues.push(item);p.cues.sort((x,y)=>x.a-y.a)})
  document.querySelectorAll('.cue')[p.cues.indexOf(item)].querySelector('textarea').focus()
}
$('audiofile').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  progress('Gắn bản thu','Đang kiểm tra tiếng…')
  try{const data=await api('audio',file);change(()=>p.cues[voiceIndex].audio=data.id)}
  finally{done()}
}
function parseSrt(text,duration=p.duration){
  const time=x=>{const [h,m,s]=x.replace(',','.').split(':');return Math.round((+h*3600+ +m*60+ +s)*1000)}
  const rows=[]
  for(const block of text.replace(/^\uFEFF/,'').replace(/\r/g,'').trim().split(/\n\s*\n/)){
    const m=block.match(/^(?:\d+\s*\n)?(\d+:\d\d:\d\d[.,]\d{1,3})\s*-->\s*(\d+:\d\d:\d\d[.,]\d{1,3})[^\n]*\n([\s\S]+)$/)
    if(!m)throw Error('SRT không hợp lệ tại câu '+(rows.length+1))
    const a=time(m[1]),b=time(m[2])
    if(a<(rows.at(-1)?.b??0)||b<=a||b>duration+50||a>=duration||m[3].length>3000)throw Error('Kiểm tra thời gian, độ dài và chồng lấn của câu '+(rows.length+1))
    rows.push({a,b:Math.min(duration,b),src:m[3].trim(),dst:''})
  }
  return rows
}
const replaceCues=()=>!p.cues.length||confirm('Thay danh sách câu và liên kết bản thu hiện tại? Có thể hoàn tác.')
$('importSrt').onclick=()=>$('srtfile').click()
$('srtfile').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file||!replaceCues())return
  const rows=parseSrt(await file.text());if(!rows.length)return toast('Không tìm thấy câu SRT hợp lệ.');change(()=>p.cues=rows)
}
async function downloadSrt(original=false){
  const project=copy(p);if(original)for(const c of project.cues)c.dst=''
  const {content}=await api('srt',project)
  const a=el('a');a.download=p.title+(original?'-original':'')+'.srt';a.href=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/plain;charset=utf-8'}));a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('download').onclick=()=>downloadSrt()
$('originalSrt').onclick=()=>downloadSrt(true)
async function perform(kind,data){
  let state=await api('start',{kind,p:data})
  while(state.busy){
    $('progress').textContent=state.status
    await new Promise(r=>setTimeout(r,350))
    state=await api('status',{id:state.id})
  }
  if(state.error)throw Error(state.error)
  return state.value
}
async function run(kind){
  if(working)return
  if(webMode){
    if(kind!=='render')return toast('Chức năng này cần bản PC.')
    if(!p)return
    progress('Xuất WebM thử nghiệm','Đang chuẩn bị · giữ tab hiển thị…',()=>webCancel?.())
    try{
      const blob=await renderBrowser(copy(p),v.src,n=>$('progress').textContent='Đang xuất · '+n+'%')
      const url=URL.createObjectURL(blob),preview=el('video');preview.controls=true;preview.src=url
      working=false;dialog('Đã tạo WebM · cần xem lại',preview,el('p','Xuất theo thời gian thực; kiểm tra hình, tiếng và điểm cắt trước khi sử dụng.'),btn('Tải WebM',()=>{const a=el('a');a.href=url;a.download=p.title+'.webm';a.click()},'accent','download'))
      modal.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
    }catch(e){working=false;dialog('Chưa hoàn tất',el('p',e.message),btn('Quay lại',()=>modal.close()))}
    return
  }
  if(kind==='transcribe'&&!replaceCues())return
  if(kind==='render'&&p.voice!=='none'&&p.cues.some(c=>(c.dst||'').trim()&&!c.audio)&&p.voice!==p.target&&!confirm('Ngôn ngữ giọng AI khác ngôn ngữ đích. Vẫn tiếp tục xuất?'))return
  if(kind==='translate'&&p.cues.some(c=>c.dst&&c.src)&&!confirm('Dịch lại và thay bản dịch cũ? Có thể hoàn tác.'))return
  if(kind==='render'&&p.voice!=='none'&&!p.cues.some(c=>projectTime(c.b)>projectTime(c.a)&&(c.src.trim()||(c.dst||'').trim()||c.audio)))return toast('Hãy thêm lời thoại hoặc tắt giọng AI trước khi xuất.')
  progress({transcribe:'Nhận diện lời thoại',translate:'Dịch phụ đề',render:'Dựng video',voice:'Tạo lời đọc WAV'}[kind],'Đang khởi động…',()=>api('cancel'))
  try{
    const result=await perform(kind,p)
    if(kind==='voice'){
      const preview=el('audio');preview.controls=true;preview.src='exports/'+result.file;working=false;dialog('Đã tạo lời đọc WAV',preview,el('p',result.file+' · '+fmt(result.duration)),btn('Mở thư mục xuất',()=>api('folder'),'accent','folder'));return
    }
    if(kind==='render'){
      const preview=el('video');preview.controls=true;preview.src='exports/'+result.file
      working=false
      dialog('Đã xuất và kiểm tra MP4',preview,el('p',info.folder+' / '+result.file+' · '+fmt(result.duration)),
        btn('Mở thư mục xuất',()=>api('folder'),'accent','folder'))
      return
    }
    if(kind==='translate')change(()=>result.translations.forEach((t,i)=>p.cues[i].dst=t))
    else change(()=>p.cues=result.cues)
    done();toast(kind==='translate'?'Đã dịch. Hãy rà lại trước khi lồng tiếng.':'Đã nhận diện '+p.cues.length+' câu.')
  }catch(e){working=false;dialog('Chưa hoàn tất',el('p',e.message),btn('Quay lại bản dựng',()=>modal.close()))}
}
$('voiceExport').onclick=()=>run('voice')
$('asr').onclick=()=>run('transcribe')
$('translate').onclick=()=>run('translate')
$('export').onclick=$('mix').onclick=()=>run('render')
function results(data,init=false){
  if(init){$('query').value=data.query;$('provider').value=data.provider}
  const list=$('results'),sch=$('schedule');list.replaceChildren();sch.replaceChildren()
  if(!data.query){sch.textContent='Chưa theo dõi chủ đề nào. Khi bật, ứng dụng sẽ tự tìm lại mỗi 6 giờ.';return}
  const date=t=>new Date(t*1000).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'})
  sch.append(el('b',(data.provider==='peer'?'PeerTube':'YouTube')+' · '+data.query),el('div',(data.at?'Đã cập nhật '+date(data.at)+' · ':'')+'Lần tới '+date(data.due)),
    el('div',data.error||'Tự cập nhật mỗi 6 giờ'),btn('Ngừng theo dõi',()=>track(true),'link'))
  if(!data.items.length&&!data.error)list.append(el('small','Chưa có kết quả tuần này. Thử từ khóa khác.'))
  for(const row of data.items){
    if(!/^https:\/\//i.test(row.url))continue
    const a=el('a',row.title);a.href=row.url;a.target='_blank';a.rel='noreferrer noopener'
    a.append(el('small',row.channel+' · '+(row.views==null?'—':Number(row.views).toLocaleString('vi-VN'))+' lượt xem · '+row.date.slice(0,10)))
    list.append(a)
  }
}
async function track(stop=false){
  const query=stop?'':$('query').value.trim()
  if(!stop&&$('provider').value==='youtube'&&!info?.youtube)return toast('Cần đặt YOUTUBE_API_KEY và mở lại ứng dụng. Xem README.md hoặc chọn PeerTube.')
  if(!stop&&!query)return toast('Nhập chủ đề cần tìm.')
  $('search').disabled=true;$('search').textContent='Đang cập nhật…'
  try{
    const value=await api('trend',{query,provider:$('provider').value})
    results(value,true)
  }finally{$('search').disabled=false;$('search').replaceChildren(icon('search'),'Tìm và theo dõi')}
}
$('search').onclick=()=>track()
$('query').onkeydown=e=>{if(e.key==='Enter'&&!$('search').disabled)track()}
$('suggest').onclick=()=>{
  const words=p.cues.map(c=>c.dst||c.src).join(' ').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]
  const freq=new Map(),omit='the and that this have you for are not with của những các vào một trong được cho này chúng mình tôi bạn khi rồi cũng'.split(' ')
  words.filter(w=>!omit.includes(w)).forEach(w=>freq.set(w,(freq.get(w)||0)+1))
  $('query').value=([...freq.keys()].sort((a,b)=>freq.get(b)-freq.get(a)).slice(0,3).join(' ')||p.title.replace(/[_-]/g,' ')).slice(0,100)
  $('query').focus();toast('Sửa lại gợi ý trước khi tìm. Từ khóa chưa được gửi đi.')
}
$('help').onclick=()=>{
  if(webMode){const link=el('a','Tải bản PC từ GitHub');link.href='https://github.com/adumaVn007/VideoEditApp';link.target='_blank';link.rel='noopener noreferrer';return dialog('Hướng dẫn bản web',el('p','Nhập video từ máy, tua, tách/xóa đoạn, nhập hoặc sửa SRT, lưu và mở dự án trong cùng trình duyệt. Xuất WebM thử nghiệm tối đa 10 phút. Giữ tab hiển thị khi xuất.'),el('p','Dữ liệu chỉ lưu trên trình duyệt; hãy giữ tệp gốc. Tải URL tệp trực tiếp hỗ trợ nguồn cho phép CORS. Link bài Instagram cần kết nối backend Render; AI, MP4, WAV, OCR, ghép, xuất hàng loạt và Video hot cần bản PC.'),link)}
  const ol=el('ol')
  for(const t of [
    'Nhập một video. Bấm vào timeline để tua. Tách hai đầu đoạn cần bỏ, chọn phần giữa rồi bấm Xóa đoạn. Ctrl+Z để hoàn tác.',
    'Tư liệu → Cắt đuôi TikTok. So sánh hai khung hình rồi đặt mốc đầu tiên cần bỏ. Chỉ áp dụng cho màn hình kết của video đã nhập.',
    'Tải Instagram nhận link bài công khai /p/… hoặc /reel/…; lưu ảnh/video công khai tìm được, từng tệp hoặc ZIP. Không cần mở dự án.',
    'Chạy SETUP-AI.cmd một lần để cài Whisper, Piper và Ollama. Phụ đề nhập SRT dùng mốc video gốc. Có thể tự thêm câu.',
    'Chọn ngôn ngữ rồi dịch. Kiểm tra từng câu và bấm biểu tượng mic để gắn bản thu riêng. Lồng tiếng AI hỗ trợ tiếng Việt và Anh.',
    'Khung dựng phát tiếng gốc. Dùng Dựng và nghe bản phối để kiểm tra đúng giọng đọc, vị trí chữ và âm lượng trong MP4. Mỗi lần tạo một tệp mới.',
    'Lưu tạo phiên bản riêng trong Projects. Để cập nhật video hot khi đóng ứng dụng, chạy ENABLE-6H.cmd trên PC.'])ol.append(el('li',t))
  dialog('Dựng video trên PC',ol,el('p','Thư mục xuất · '+info.folder))
}
window.onkeydown=e=>{
  if(modal.open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||!p)return
  if(e.code==='Space'){e.preventDefault();$('play').click()}
  if(e.key==='Delete')$('remove').click()
  if(e.ctrlKey&&['s','z','y'].includes(e.key.toLowerCase())){
    e.preventDefault();$(({s:'save',z:e.shiftKey?'redo':'undo',y:'redo'})[e.key.toLowerCase()]).click()
  }
}
async function init(){
  draw()
  if(webMode){
    $('mode').textContent='Bản web · xử lý tại máy';$('export').textContent='Xuất WebM';$('schedule').textContent='Video hot cần bản PC.'
    $('mix').nextElementSibling.textContent='Lồng tiếng và xuất MP4 cần bản PC.'
    $('voice').nextElementSibling.textContent='Giọng AI cần bản PC.'
    $('audiofile').previousElementSibling.textContent='Gắn bản thu cần bản PC.'
    $('outro').dataset.tip='Đặt mốc cắt đuôi thủ công';$('outro').title=$('outro').dataset.tip;
    info=await api('info');return
  }
  info=await api('info');results(info.trends,true)
  setInterval(async()=>{try{const status=await api('ping');if(!$('search').disabled)results(status.trends)}catch{toast('Mất kết nối cục bộ. Kiểm tra cửa sổ VideoEditApp.')}},30000)
}
init()

function row(...nodes){
  const box=el('div',undefined,'row')
  box.append(...nodes)
  return box
}
function downloadLink(url,name,label){
  const a=el('a',label||'Lưu '+name,'file-download')
  a.href=url;a.download=name;a.referrerPolicy='no-referrer';a.rel='noreferrer';return a
}
function savedMediaDialog(data,again,online=null){
  working=false
  const list=el('div',undefined,'photos')
  const fileURL=name=>online?online.base+'/api/instagram/file/'+online.id+'/'+encodeURIComponent(name):'downloads/'+data.folder+'/'+name
  for(const item of data.files){
    const name=item.file
    const detail=item.kind==='image'?item.width+' × '+item.height:(item.size||'Video')+' · '+fmt(item.duration)
    list.append(row(el('span',name,'grow'),el('small',detail),downloadLink(fileURL(name),name,'Lưu')))
  }
  const controls=row(
    ...(data.archive?[downloadLink(fileURL(data.archive),data.archive,'Lưu tất cả (ZIP)')]:[]),
    ...(!online?[btn('Mở thư mục',()=>api('folder',{album:data.folder}),'','folder')]:[]),btn('Tải link khác',again))
  dialog((online?'Đã chuẩn bị ':'Đã lưu ')+data.files.length+' tệp',list,
    el('small',data.failed?'Không tải được '+data.failed+' mục trong bài.':'Các tệp hợp lệ đã được lưu nguyên byte.'),
    ...(data.cover_only?[el('small','Trang có thể chỉ cung cấp ảnh bìa; chưa thể xác nhận đã đủ toàn bộ album.','warning')]:[]),
    el('p',online?'Tệp tạm trên backend · hãy bấm Lưu trước khi hết hạn 10 phút.':(info?.folder||'Exports')+' / '+data.folder),controls)
}
function instagramForm(value='',error=''){
  if(webMode)return onlineInstagramForm(value,error)
  const input=el('input');input.id='postLink';input.type='url';input.maxLength=8192
  input.placeholder='https://www.instagram.com/p/…';input.style.width='100%'
  input.setAttribute('aria-label','Link bài Instagram');input.value=value
  const message=el('small',error,'warning');message.setAttribute('role','status')
  const submit=btn('Tải ảnh và video',async()=>{
    if(working)return
    const url=input.value.trim()
    if(!url){message.textContent='Hãy dán link bài Instagram.';input.focus();return}
    progress('Tải Instagram','Đang kết nối…',()=>api('cancel'))
    try{savedMediaDialog(await perform('instagram_media',{url}),()=>instagramForm())}
    catch(e){working=false;instagramForm(url,e.message)}
  },'accent','download')
  input.onkeydown=e=>{if(e.key==='Enter')submit.click()}
  dialog('Tải ảnh / video Instagram',el('p','Dán link bài công khai, Reel, link chia sẻ hoặc link tệp CDN. Lưu ảnh và video mà trang công khai cung cấp ở độ phân giải cao nhất tìm được.'),input,submit,message,el('small','Chỉ tải tư liệu có quyền sử dụng. Không hỗ trợ bài riêng tư, đăng nhập hoặc DRM.'))
  input.focus()
}
function onlineInstagramForm(value='',error=''){
  const cfg=cloudMediaConfig()
  const endpoint=el('input');endpoint.type='url';endpoint.placeholder='https://…onrender.com';endpoint.value=cfg.base;endpoint.style.width='100%'
  endpoint.setAttribute('aria-label','Địa chỉ backend Render')
  const access=el('input');access.type='password';access.placeholder='Mã truy cập backend';access.value=cfg.key;access.autocomplete='off';access.style.width='100%'
  access.setAttribute('aria-label','Mã truy cập backend')
  endpoint.oninput=()=>{if(endpoint.value!==cfg.base)access.value=''}
  const input=el('input');input.type='url';input.maxLength=2048;input.value=value;input.style.width='100%'
  input.placeholder='https://www.instagram.com/p/…';input.setAttribute('aria-label','Link bài Instagram')
  const settings=el('details');settings.open=!cfg.base||!cfg.key||!!error
  settings.append(el('summary','Kết nối backend'),el('small','Địa chỉ dịch vụ Render và mã truy cập riêng (không phải mật khẩu Instagram).'),endpoint,access)
  const message=el('small',error,'warning');message.setAttribute('role','status')
  const submit=btn('Tải ảnh và video',async()=>{
    if(working)return
    let base,key,url
    try{
      base=cloudBackendURL(endpoint.value);key=access.value.trim();url=input.value.trim()
      if(key.length<24)throw Error('Nhập mã truy cập backend (ít nhất 24 ký tự).')
      const post=new URL(url)
      if(post.protocol!=='https:'||!['instagram.com','www.instagram.com','m.instagram.com'].includes(post.hostname))throw Error('Dán link bài Instagram công khai.')
    }catch(e){message.textContent=e.message;settings.open=!endpoint.value||!access.value;return}
    saveCloudMediaConfig(base,key)
    const controller=new AbortController();let job=null
    const cancel=()=>{controller.abort();if(job)cloudRequest(base,'/api/instagram/cancel/'+job,key,{}).catch(()=>{})}
    progress('Tải Instagram','Đang kết nối backend…',cancel)
    const timer=setTimeout(cancel,360000)
    try{
      const data=await cloudInstagram(base,key,url,controller.signal,id=>{job=id},status=>$('progress').textContent=status)
      savedMediaDialog(data,()=>onlineInstagramForm(),{base,id:job})
    }catch(e){working=false;onlineInstagramForm(url,e.message)}
    finally{clearTimeout(timer)}
  },'accent','download')
  input.onkeydown=e=>{if(e.key==='Enter')submit.click()}
  dialog('Tải ảnh / video Instagram',el('p','Dán link Copy link của bài công khai hoặc Reel. Backend đọc những tệp Instagram công khai cung cấp và lưu về điện thoại.'),
    input,settings,submit,message,el('small','Gói miễn phí: tổng 160 MiB/bài, video tối đa 128 MiB, tệp tạm giữ 10 phút. Không hỗ trợ đăng nhập, bài riêng tư hoặc DRM.'))
  input.focus()
}
$('instagram').onclick=()=>{v.pause();instagramForm()}

function trimDialog(suggestion,error=''){
  const length=timelineLength(), last=p.clips.at(-1), offset=length-last[1]
  // Slider and numeric input use project milliseconds. Convert only at the cut.
  const low=Math.max(80,length-10000), high=length-1
  if(high<low){done();return toast('Video quá ngắn để cắt.')}
  const initial=suggestion===null?null:suggestion+offset
  const atCursor=clock>=low&&clock<=high
  const notice=el('p',initial!==null?'Đã tìm thấy cảnh tối có thể là màn hình kết. Kiểm tra hai khung hình trước khi cắt.':
    (error||'Chưa nhận ra màn hình kết.')+' Chọn thủ công điểm bắt đầu đoạn logo trong 10 giây cuối.')
  const samples=el('div',undefined,'samples')
  function frame(label){
    const frame=el('figure'), player=el('video')
    player.muted=true;player.playsInline=true;player.preload='auto';player.src=v.src
    player.onerror=()=>{notice.textContent='Không đọc được khung hình. Kiểm tra codec hoặc đặt mốc thủ công.'}
    frame.append(player,el('figcaption',label));samples.append(frame)
    return player
  }
  const before=frame('Giữ lại'),after=frame('Bỏ từ đây')
  const slider=el('input'), number=el('input'), report=el('small')
  slider.type='range';slider.min=low;slider.max=high;slider.step=1
  slider.setAttribute('aria-label','Điểm cắt trên bản dựng')
  number.type='number';number.min=low/1000;number.max=high/1000;number.step=.001
  number.id='cutSeconds';number.setAttribute('aria-label','Điểm cắt (giây)')
  const apply=btn('Cắt đuôi',()=>{
    const cut=Number(slider.value)
    if(apply.disabled||cut<low||cut>high)return
    let left=cut
    const clips=[]
    for(const [a,b] of p.clips){
      if(left<=0)break
      clips.push([a,Math.min(b,a+left)])
      left-=b-a
    }
    change(()=>{p.clips=clips;selected=clips.length-1})
    modal.close();seek(cut)
    toast('Đã bỏ '+fmt(length-cut)+' ở cuối. Ctrl+Z để hoàn tác.')
  },'accent','split')
  apply.id='applyTrim'
  function show(t,typing=false){
    apply.disabled=!Number.isInteger(t)||t<low||t>high
    if(apply.disabled){report.textContent='Chọn từ '+fmt(low)+' đến '+fmt(high)+'.';return}
    slider.value=t
    if(!typing)number.value=(t/1000).toFixed(3)
    before.currentTime=sourceTime(t-1)/1000
    after.currentTime=sourceTime(Math.min(length-1,t+1))/1000
    const crosses=p.cues.some(c=>projectTime(c.a)<t&&projectTime(c.b)>t)
    report.textContent='Giữ '+fmt(t)+'  ·  Bỏ '+fmt(length-t)+(crosses?'  ·  Cắt ngang lời thoại, hãy kiểm tra lại câu cuối.':'')
  }
  number.oninput=()=>show(Math.round(number.valueAsNumber*1000),true)
  number.onchange=()=>{if(!apply.disabled)show(+slider.value)}
  slider.oninput=()=>show(+slider.value)
  const jump=delta=>show(Math.max(low,Math.min(high,Number(slider.value)+delta)))
  const controls=row(btn('− 0,1 s',()=>jump(-100)),number,btn('+ 0,1 s',()=>jump(100)),el('span',undefined,'grow'),apply)
  dialog('Cắt đuôi TikTok',notice,samples,slider,report,controls)
  show(initial??(atCursor?clock:Math.max(low,length-2000)))
}
$('outro').onclick=async()=>{
  if(!p||working)return
  if(webMode){v.pause();return trimDialog(null,'Bản web đặt mốc thủ công.')}
  progress('Cắt đuôi TikTok','Đang tìm màn hình kết…',()=>api('cancel'))
  try{
    const result=await perform('outro',p)
    working=false;trimDialog(result.cut)
  }catch(e){
    working=false
    if(e.message.includes('Đã hủy')){done();toast(e.message)}
    else trimDialog(null,e.message)
  }
}
