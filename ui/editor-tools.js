'use strict'
const composition=$('composition'), effectFields=$('effectFields')
let previewImages=new Map(), previewImageKey='', previewImageGeneration=0, releasePreviewImages
let previewMusic=null, previewMusicURL='', previewMusicKey='', musicGeneration=0, selectingMask=false, dragMask=null
function clearMusic(){
  previewMusic?.pause();previewMusic=null
  if(previewMusicURL.startsWith('blob:'))URL.revokeObjectURL(previewMusicURL)
  previewMusicURL=''
}
function refreshEffectPreview(){
  const enabled=!!p?.effects
  composition.hidden=!enabled;v.classList.toggle('composited',enabled)
  if(enabled)$('caption').hidden=true
  const e=editSettings(p)
  const key=enabled?e.logos.map(x=>x.id).join(','):''
  if(key!==previewImageKey){
    previewImageKey=key;const generation=++previewImageGeneration
    releasePreviewImages?.();releasePreviewImages=null;previewImages=new Map()
    if(key)effectImages(e).then(result=>{
      if(generation!==previewImageGeneration){result.release();return}
      previewImages=result.map;releasePreviewImages=result.release;refreshEffectPreview()
    }).catch(err=>{if(generation===previewImageGeneration)toast(err.message)})
  }
  const musicKey=enabled&&e.music?e.music.id:''
  if(musicKey!==previewMusicKey){
    previewMusicKey=musicKey;const generation=++musicGeneration;clearMusic()
    if(musicKey)effectURL(musicKey).then(url=>{
      if(generation!==musicGeneration){if(url.startsWith('blob:'))URL.revokeObjectURL(url);return}
      previewMusicURL=url;previewMusic=new Audio(url);previewMusic.preload='auto'
      previewMusic.onloadedmetadata=refreshEffectPreview
      previewMusic.onerror=()=>toast('Không xem trước được nhạc này. Thử MP3 hoặc WAV.')
    }).catch(err=>toast(err.message))
  }
  if(previewMusic){
    previewMusic.volume=e.musicVolume/100;previewMusic.loop=e.musicLoop
    if(Number.isFinite(previewMusic.duration)&&previewMusic.duration>0){
      const time=clock/1000, active=e.musicLoop||time<previewMusic.duration
      const expected=e.musicLoop?time%previewMusic.duration:Math.min(time,previewMusic.duration)
      if(Math.abs(previewMusic.currentTime-expected)>.18)previewMusic.currentTime=expected
      if(v.paused||!active||working)previewMusic.pause()
      else if(previewMusic.paused)previewMusic.play().catch(()=>{})
    }
  }
  if(!enabled||!v.videoWidth||v.readyState<2)return
  const g=editGeometry(v.videoWidth,v.videoHeight,e),factor=Math.min(1,1280/Math.max(g.ow,g.oh))
  const w=even(g.ow*factor),h=even(g.oh*factor)
  if(composition.width!==w||composition.height!==h){composition.width=w;composition.height=h}
  const ctx=composition.getContext('2d')
  paintComposition(ctx,v,p,previewImages,!$('effects').hidden)
  if(dragMask){const {a,b}=dragMask;ctx.save();ctx.strokeStyle='#ff805d';ctx.lineWidth=3;ctx.setLineDash([6,4]);ctx.strokeRect(a.x*w/100,a.y*h/100,(b.x-a.x)*w/100,(b.y-a.y)*h/100);ctx.restore()}
}
for(const event of ['loadeddata','seeked','pause','play','ended'])v.addEventListener(event,refreshEffectPreview)
function editChange(fn){if(!p)return;change(()=>{p.effects=editSettings(p);fn(p.effects)})}
function drawEffectFields(){
  effectFields.replaceChildren()
  if(!p){effectFields.append(el('p','Nhập video để chỉnh hiệu ứng.'));return}
  const e=editSettings(p)
  const group=title=>{const g=el('div',undefined,'fx-group');g.append(el('h3',title));effectFields.append(g);return g}
  function field(g,label,key,type,min,max,options){
    const wrap=el('label',undefined,'fx-field'),n=el(type==='select'?'select':'input')
    wrap.append(el('span',label),n)
    if(type==='select')for(const [value,text] of options){const opt=el('option',text);opt.value=value;n.append(opt)}
    else{n.type=type;if(type==='number'){n.min=min;n.max=max;n.step=1}if(type==='text')n.maxLength=500}
    if(type==='checkbox')n.checked=e[key];else n.value=e[key]
    n.id='fx-'+key
    n.onchange=()=>{
      let value=type==='checkbox'?n.checked:type==='number'||key==='resolution'?Number(n.value):n.value
      if(type==='number'&&(!Number.isInteger(value)||value<min||value>max)){n.value=e[key];return toast('Giá trị từ '+min+' đến '+max+'.')}
      editChange(x=>x[key]=value)
    }
    g.append(wrap);return n
  }
  let g=group('Khung hình')
  field(g,'Tỷ lệ','ratio','select',0,0,[['source','Gốc'],['16:9','16:9 ngang'],['9:16','9:16 dọc'],['4:3','4:3'],['1:1','1:1 vuông']])
  field(g,'Độ phân giải','resolution','select',0,0,[[0,'Theo nguồn'],[720,'HD · 720'],[1080,'FHD · 1080'],[1440,'2K · 1440']])
  field(g,'Zoom (%)','zoom','number',100,250);field(g,'Tâm cắt X (%)','panX','number',0,100);field(g,'Tâm cắt Y (%)','panY','number',0,100)
  field(g,'Lật ngang','mirror','checkbox')
  g=group('Kiểu phụ đề')
  field(g,'Font','font','select',0,0,['Arial','Verdana','Tahoma','Georgia','DejaVu Sans'].map(x=>[x,x]))
  field(g,'Cỡ (% chiều cao)','size','number',2,15);field(g,'Màu chữ','color','color')
  field(g,'Màu viền','outlineColor','color');field(g,'Viền (% cỡ chữ)','outline','number',0,25)
  field(g,'Nền (%)','background','number',0,100);field(g,'Màu nền','bgColor','color')
  field(g,'Vị trí X (%)','subX','number',5,95);field(g,'Vị trí Y (%)','subY','number',5,98)
  g.append(btn('Căn giữa dưới',()=>editChange(x=>{x.subX=50;x.subY=92})))
  g=group('Che vùng phụ đề gốc')
  g.append(el('small','Kéo vùng trên khung xem trước hoặc nhập tọa độ phần trăm. Pixel hóa, làm mờ hoặc che màu; không phục hồi hình gốc.'))
  field(g,'Chỉ khi có câu','maskCueOnly','checkbox')
  field(g,'Kiểu che','maskMode','select',0,0,[['pixel','Pixel hóa'],['blur','Làm mờ'],['solid','Che màu']])
  field(g,'Màu che','maskColor','color')
  const addMask=btn(selectingMask?'Hủy vẽ vùng':'Vẽ vùng che',()=>{
    if(!p.effects)editChange(()=>{})
    selectingMask=!selectingMask;composition.classList.toggle('drawing',selectingMask);drawEffectFields()
    if(selectingMask){v.pause();toast('Kéo một hình chữ nhật trên bản xem trước.')}
  })
  addMask.disabled=e.masks.length>=6;g.append(addMask)
  const scan=btn('OCR gợi ý vùng phụ đề',()=>scanSubtitle(),'','spark');scan.disabled=webMode||e.masks.length>=6;scan.title=webMode?'Cần bản PC và Tesseract.':'Quét trên máy qua Tesseract; cần kiểm tra gợi ý.';g.append(scan)
  function boxFields(group,key,items){
    items.forEach((b,i)=>{
      const box=el('div',undefined,'fx-box'),grid=el('div',undefined,'fx-grid')
      const remove=btn('Xóa '+(key==='masks'?'vùng':'logo')+' '+(i+1),()=>editChange(x=>x[key].splice(i,1)),'','trash')
      for(const [k,title] of [['x','X (%)'],['y','Y (%)'],['w','Rộng (%)'],['h','Cao (%)']]){
        const label=el('label',title),n=el('input');n.type='number';n.min=k==='x'||k==='y'?0:2;n.max=100;n.value=b[k];n.setAttribute('aria-label',title+' '+key+' '+(i+1))
        n.onchange=()=>{
          const value=Number(n.value),next={...b,[k]:value}
          if(!Number.isInteger(value)||next.x<0||next.y<0||next.w<2||next.h<2||next.x+next.w>100||next.y+next.h>100){n.value=b[k];return toast('Vùng phải nằm hoàn toàn trong khung.')}
          editChange(x=>x[key][i]=next)
        };label.append(n);grid.append(label)
      }
      box.append(remove,grid);group.append(box)
    })
  }
  boxFields(g,'masks',e.masks)
  if(e.masks.length)g.append(btn('Xóa toàn bộ vùng',()=>editChange(x=>x.masks=[])))
  g=group('Logo / hình chèn')
  const addLogo=btn('Nhập logo PNG / JPG / WebP',()=>$('logoFile').click(),'','photo');addLogo.disabled=e.logos.length>=6;g.append(addLogo)
  boxFields(g,'logos',e.logos)
  g=group('Chữ chèn')
  field(g,'Nội dung','text','text');field(g,'Cỡ (%)','textSize','number',2,15)
  field(g,'Chuyển động','textMotion','select',0,0,[['static','Đứng yên'],['scroll','Chạy ngang'],['bounce','Di chuyển chéo']])
  field(g,'Vị trí X (%)','textX','number',5,95);field(g,'Vị trí Y (%)','textY','number',5,98)
  g=group('Nhạc nền')
  g.append(el('small',e.music?e.music.name||'Đã gắn nhạc':'Chưa có nhạc nền'))
  g.append(btn(e.music?'Thay nhạc':'Chọn nhạc nền',()=>$('musicFile').click(),'','wave'))
  if(e.music)g.append(btn('Gỡ nhạc',()=>editChange(x=>x.music=null),'','trash'))
  field(g,'Âm lượng (%)','musicVolume','number',0,100);field(g,'Lặp đến hết video','musicLoop','checkbox')
  effectFields.append(btn('Đặt lại tất cả hiệu ứng',()=>{if(confirm('Đặt lại hiệu ứng hình và nhạc nền? Có thể hoàn tác.'))change(()=>delete p.effects)}))
}
function cancelMaskSelection(){const was=selectingMask;selectingMask=false;dragMask=null;composition.classList.remove('drawing');if(was)drawEffectFields()}
function maskPoint(event){
  const r=composition.getBoundingClientRect(),scale=Math.min(r.width/composition.width,r.height/composition.height)
  const w=composition.width*scale,h=composition.height*scale
  return {x:Math.max(0,Math.min(100,Math.round((event.clientX-r.left-(r.width-w)/2)*100/w))),y:Math.max(0,Math.min(100,Math.round((event.clientY-r.top-(r.height-h)/2)*100/h)))}
}
composition.onpointerdown=event=>{if(!selectingMask||!p||!v.videoWidth)return;const a=maskPoint(event);dragMask={a,b:a};composition.setPointerCapture(event.pointerId)}
composition.onpointermove=event=>{if(dragMask){dragMask.b=maskPoint(event);refreshEffectPreview()}}
composition.onpointerup=event=>{
  if(!dragMask)return
  const {a}=dragMask,b=maskPoint(event);dragMask=null;selectingMask=false;composition.classList.remove('drawing')
  const box={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}
  if(box.w<2||box.h<2){drawEffectFields();refreshEffectPreview();return toast('Vùng quá nhỏ.')}
  editChange(x=>x.masks.push(box))
}
composition.onpointercancel=()=>{dragMask=null;selectingMask=false;composition.classList.remove('drawing');drawEffectFields();refreshEffectPreview()}
for(const [id,kind] of [['logoFile','image'],['musicFile','audio']])$(id).onchange=async event=>{
  const file=event.target.files[0];event.target.value='';if(!file||!p)return
  progress('Nhập tư liệu hiệu ứng','Kiểm tra tệp trên thiết bị…')
  try{const meta=await api(kind,file);editChange(x=>{if(kind==='image')x.logos.push({id:meta.id,name:file.name,x:78,y:4,w:18,h:18});else x.music={id:meta.id,name:file.name}})}
  catch(err){toast(err.message)}finally{done()}
}
$('mergeVideos').onclick=()=>$('mergeFiles').click()
$('mergeFiles').onchange=event=>{
  const files=Array.from(event.target.files);event.target.value=''
  if(files.length<2||files.length>20)return toast('Chọn 2–20 video.')
  if(!replaceOK())return
  v.pause()
  function setup(){
    const nodes=files.map((file,i)=>row(el('span',(i+1)+'. '+file.name,'grow'),btn('↑',()=>{if(i>0){[files[i-1],files[i]]=[files[i],files[i-1]];setup()}}),btn('↓',()=>{if(i+1<files.length){[files[i+1],files[i]]=[files[i],files[i+1]];setup()}})))
    dialog('Thứ tự ghép video',el('p','Tạo video nguồn mới ở 30 fps, cùng khung với video đầu tiên. Thêm viền đen cho video khác tỷ lệ; bản gốc không đổi.'),...nodes,btn('Ghép và mở bản dựng mới',async()=>{
      progress('Ghép nhiều video','Đang nhập tư liệu…')
      try{
        const ids=[]
        for(const [i,file] of files.entries()){$('progress').textContent='Nhập '+(i+1)+' / '+files.length;ids.push((await api('video',file)).id)}
        progress('Ghép video','Đang chuẩn bị…',()=>api('cancel'))
        const meta=await perform('merge',{ids})
        await mount({...meta,title:'Video ghép',name:'Video ghép.mp4',clips:[[0,meta.duration]],cues:[],target:'vi',voice:'none',original:100,dub:90,burn:true})
        done();toast('Đã ghép '+files.length+' video.')
      }catch(err){working=false;dialog('Chưa hoàn tất',el('p',err.message),btn('Quay lại',()=>modal.close()))}
    },'accent'))
  }
  setup()
}
$('batchRender').onclick=async()=>{
  const available=(await api('info')).projects.filter(x=>!x.missing)
  if(!available.length)return toast('Lưu ít nhất một dự án trước khi xuất hàng loạt.')
  const picks=available.map(x=>{const check=el('input');check.type='checkbox';check.checked=false;const label=el('label');label.append(check,el('span',x.title+' · '+new Date(x.at*1000).toLocaleString('vi-VN')));return {x,check,label}})
  dialog('Xuất hàng loạt',el('p','Chọn các bản lưu cần render MP4 lần lượt. Bản đang chỉnh sửa không được đưa vào nếu chưa lưu.'),...picks.map(i=>i.label),btn('Bắt đầu hàng loạt',async()=>{
    const jobs=picks.filter(i=>i.check.checked);if(!jobs.length)return toast('Chọn ít nhất một dự án.')
    let canceled=false,ok=[],errors=[]
    progress('Xuất hàng loạt','Đang chuẩn bị…',()=>{canceled=true;api('cancel').catch(()=>{})})
    for(const [i,item] of jobs.entries()){
      if(canceled)break
      try{
        const project=await api('open',{key:item.x.key});if(canceled)break
        $('progress').textContent='Bản '+(i+1)+' / '+jobs.length
        const result=await perform('render',project);ok.push(item.x.title+' → '+result.file)
      }catch(err){errors.push(item.x.title+': '+err.message)}
    }
    working=false;dialog(canceled?'Đã dừng hàng loạt':'Hoàn tất hàng đợi',el('p',ok.length+' thành công · '+errors.length+' lỗi · '+(jobs.length-ok.length-errors.length)+' chưa chạy'),...ok.map(x=>el('p',x)),...errors.map(x=>el('p',x,'warning')),btn('Mở thư mục xuất',()=>api('folder'),'accent','folder'))
  },'accent'))
}
function scanSubtitle(){
  const language=el('select')
  for(const [value,name] of [['eng','English'],['vie','Tiếng Việt'],['chi_sim','中文 giản thể'],['chi_tra','中文 phồn thể'],['jpn','日本語'],['kor','한국어']]){const opt=el('option',name);opt.value=value;language.append(opt)}
  dialog('Quét vùng chữ trên video',el('p','Tesseract OCR quét 7 khung hình trong phần giữ lại. Cần cài công cụ cùng bộ ngôn ngữ. Có thể nhận nhầm chữ trong cảnh; chỉ tạo gợi ý, không tự xóa.'),language,btn('Quét',async()=>{
    progress('Quét phụ đề gốc','Đang chuẩn bị…',()=>api('cancel'))
    try{
      const result=await perform('scan',{...copy(p),ocrLanguage:language.value})
      working=false
      if(!result.box)return dialog('Chưa nhận được vùng rõ ràng',el('p','Hãy vẽ vùng thủ công hoặc chọn ngôn ngữ OCR đúng.'))
      dialog('Tìm được vùng chữ',el('p','OCR nhận được '+result.samples+' khung hình. Thêm vùng che này, sau đó xem trước và chỉnh tọa độ.'),btn('Thêm vùng gợi ý',()=>{editChange(x=>x.masks.push(result.box));modal.close()},'accent'))
    }catch(err){working=false;dialog('Không thể quét',el('p',err.message))}
  },'accent'))
}
$('standaloneTts').disabled=webMode
$('standaloneTts').title=webMode?'Cần bản PC và Piper.':'Tạo WAV từ văn bản hoặc tệp SRT, không cần video.'
$('standaloneTts').onclick=()=>{
  const voice=el('select'), text=el('textarea'), seconds=el('input'), srtFile=el('input')
  for(const [code,title] of [['vi','Tiếng Việt · VAIS 1000'],['en','English · Lessac']]){const option=el('option',title);option.value=code;voice.append(option)}
  text.placeholder='Nhập lời đọc hoặc chọn SRT';text.maxLength=3000;text.rows=6
  seconds.type='number';seconds.min=1;seconds.max=3600;seconds.value=30;seconds.title='Thời lượng WAV (giây) cho văn bản thường'
  srtFile.type='file';srtFile.accept='.srt';let imported=null
  const note=el('small','Văn bản thường: đặt thời lượng WAV. Với SRT, giữ đúng mốc thời gian.')
  srtFile.onchange=async()=>{try{imported=parseSrt(await srtFile.files[0].text(),3600000);note.textContent='Đã đọc '+imported.length+' câu SRT · '+fmt(imported.at(-1).b)}catch(err){imported=null;toast(err.message)}}
  text.oninput=()=>{if(imported){imported=null;srtFile.value='';note.textContent='Đang dùng văn bản thường.'}}
  dialog('Text to Speech · WAV',voice,text,seconds,srtFile,note,btn('Tạo WAV',async()=>{
    const duration=imported?imported.at(-1).b:Math.round(Number(seconds.value)*1000)
    const cues=imported||[{a:0,b:duration,src:text.value.trim(),dst:''}]
    if(!cues.some(c=>c.src.trim())||!Number.isInteger(duration)||duration<=0||duration>3600000)return toast('Nhập lời đọc và thời lượng hợp lệ.')
    progress('Tạo WAV','Đang nạp giọng Piper…',()=>api('cancel'))
    try{
      const result=await perform('tts',{voice:voice.value,duration,cues})
      const player=el('audio');player.controls=true;player.src='exports/'+result.file;working=false
      dialog('Đã tạo WAV',player,el('p',result.file),btn('Mở thư mục xuất',()=>api('folder'),'accent','folder'))
    }catch(err){working=false;dialog('Chưa hoàn tất',el('p',err.message))}
  },'accent'))
}
let browserDownloadURL=null
function directDownloadForm(value='',error=''){
  if(browserDownloadURL){URL.revokeObjectURL(browserDownloadURL);browserDownloadURL=null}
  const input=el('input');input.type='url';input.maxLength=8192;input.placeholder='https://…/photo.jpg hoặc video.mp4';input.style.width='100%';input.value=value
  input.setAttribute('aria-label','URL tệp ảnh hoặc video')
  const go=btn('Tải tệp',async()=>{
    if(working)return
    const url=input.value.trim()
    if(!url)return toast('Nhập URL tệp.')
    const controller=new AbortController()
    progress('Tải tệp','Đang kết nối…',webMode?()=>controller.abort():()=>api('cancel'))
    const timer=webMode?setTimeout(()=>controller.abort(),180000):null
    try{
      if(webMode){
        const file=await fetchDirectMedia(url,controller.signal,msg=>$('progress').textContent=msg)
        browserDownloadURL=URL.createObjectURL(file);working=false
        dialog('Tệp đã tải xong · lưu vào thiết bị',el('p',file.name+' · '+(file.size/1048576).toFixed(2)+' MiB'),
          row(downloadLink(browserDownloadURL,file.name,'Lưu tệp'),
            ...(file.type.startsWith('video/')?[btn('Mở để dựng',()=>upload(file))]:[]),
            btn('Tải link khác',()=>directDownloadForm())))
      }else{
        const data=await perform('save_direct',{url})
        savedMediaDialog(data,()=>directDownloadForm())
        const item=data.files[0]
        if(item.kind==='video')content.append(btn('Mở để dựng',async()=>{
          try{
            if(!replaceOK())return
            progress('Mở video','Đang sao chép tư liệu đã tải…')
            const meta=await perform('import_download',{folder:data.folder,file:item.file})
            await mount({...meta,title:'Video đã tải',name:item.file,clips:[[0,meta.duration]],cues:[],target:'vi',voice:'none',original:100,dub:90,burn:true})
            done()
          }catch(e){working=false;savedMediaDialog(data,()=>directDownloadForm());toast(e.message)}
        }))
      }
    }catch(e){working=false;directDownloadForm(url,e.message)}
    finally{if(timer)clearTimeout(timer)}
  },'accent','download')
  input.onkeydown=e=>{if(e.key==='Enter')go.click()}
  dialog('Tải ảnh / video từ URL trực tiếp',
    el('p',webMode?'Chỉ tải URL tệp HTTPS công khai có CORS; tối đa 32 MiB/ảnh, 256 MiB/video. Với link bài Instagram hãy dùng công cụ Instagram bản PC.':'Chỉ tải URL tệp HTTPS công khai; tối đa 32 MiB/ảnh, 2 GiB/video. Không hỗ trợ trang xem, DRM hoặc vượt hạn chế truy cập.'),
    input,go,el('small',error,'warning'),el('small','Chỉ lưu tư liệu bạn có quyền sử dụng.'))
}
$('downloadVideo').onclick=()=>{v.pause();directDownloadForm()}
$('downloadVideo').title='Tải ảnh hoặc video từ URL tệp HTTPS.'
function clearBrowserDownload(){if(browserDownloadURL){URL.revokeObjectURL(browserDownloadURL);browserDownloadURL=null}}
modal.addEventListener('close',clearBrowserDownload)
window.addEventListener('pagehide',clearBrowserDownload)
$('apiSettings').onclick=async()=>{
  const status=await api('info')
  const link=el('a','Mở YouTube Studio để đăng thủ công');link.href='https://studio.youtube.com/';link.target='_blank';link.rel='noopener noreferrer'
  dialog('Kết nối AI và API',el('p',webMode?'Bản web chỉ xử lý media tại thiết bị, không có máy chủ AI.':'Bản PC: Whisper và Piper xử lý cục bộ; dịch Qwen qua Ollama tại 127.0.0.1:11434. Cài qua SETUP-AI.cmd.'),
    el('p','YouTube Data API · '+(status.youtube?'Đã phát hiện khóa':'Chưa đặt YOUTUBE_API_KEY')+'. Khóa nằm trong biến môi trường trên PC, không đưa vào dự án.'),
    el('p','OCR · Tesseract cục bộ cần cài riêng, cùng gói ngôn ngữ phù hợp.'),
    el('small','Chưa kết nối OAuth để tự động đăng video. Không có chức năng upload âm thầm.'),link)
}
window.addEventListener('pagehide' ,()=>{clearMusic();releasePreviewImages?.()})
buttons();drawEffectFields();refreshEffectPreview()
