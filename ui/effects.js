'use strict'
// Same percent coordinate system as effects.py: crop → mirror → masks → logos → text.
const EDIT_DEFAULT={ratio:'source',resolution:0,zoom:100,panX:50,panY:50,mirror:false,
  font:'Arial',size:5,color:'#ffffff',outlineColor:'#000000',outline:10,background:0,bgColor:'#000000',subX:50,subY:92,
  masks:[],maskCueOnly:false,maskMode:'pixel',maskColor:'#000000',logos:[],text:'',textX:50,textY:12,textSize:5,textMotion:'static',music:null,musicVolume:25,musicLoop:true}
function editSettings(p){return {...structuredClone(EDIT_DEFAULT),...p?.effects}}
const even=n=>Math.max(2,Math.floor(n/2)*2)
function editGeometry(w,h,e){
  const ratio=e.ratio==='source'?w/h:({'16:9':16/9,'9:16':9/16,'4:3':4/3,'1:1':1})[e.ratio]
  const cw=even(Math.min(w,h*ratio)*100/e.zoom),ch=even(Math.min(h,w/ratio)*100/e.zoom)
  const x=Math.floor((w-cw)*e.panX/100),y=Math.floor((h-ch)*e.panY/100)
  const ow=e.resolution?even(e.resolution*Math.max(1,ratio)):e.ratio==='source'?Math.ceil(w/2)*2:even(Math.min(w,h*ratio))
  const oh=e.resolution?even(e.resolution*Math.max(1,1/ratio)):e.ratio==='source'?Math.ceil(h/2)*2:even(Math.min(h,w/ratio))
  return {x,y,cw,ch,ow,oh}
}
function editBox(b,w,h){const x=Math.floor(b.x*w/100),y=Math.floor(b.y*h/100)
  return [x,y,Math.max(1,Math.min(w-x,Math.floor(b.w*w/100))),Math.max(1,Math.min(h-y,Math.floor(b.h*h/100)))]}
function effectURL(id){return webMode?browserStore.mediaURL(id):Promise.resolve('asset/'+id)}
async function effectImages(e){
  const map=new Map(),urls=[]
  try{
    for(const logo of e.logos){
      if(map.has(logo.id))continue
      const url=await effectURL(logo.id);urls.push(url)
      const img=new Image();img.src=url;await img.decode();map.set(logo.id,img)
    }
    return {map,release:()=>urls.forEach(u=>{if(u.startsWith('blob:'))URL.revokeObjectURL(u)})}
  }catch(err){urls.forEach(u=>{if(u.startsWith('blob:'))URL.revokeObjectURL(u)});throw Error('Thiếu hoặc không đọc được ảnh logo. Hãy nhập lại logo.')}
}
function paintComposition(ctx,video,p,images=new Map(),bounds=false){
  const e=editSettings(p),w=ctx.canvas.width,h=ctx.canvas.height
  if(!video.videoWidth||video.readyState<2)return
  const g=editGeometry(video.videoWidth,video.videoHeight,e)
  ctx.save();ctx.clearRect(0,0,w,h)
  if(e.mirror){ctx.translate(w,0);ctx.scale(-1,1)}
  if(!p.effects)ctx.drawImage(video,0,0,w,h)
  else ctx.drawImage(video,g.x,g.y,g.cw,g.ch,0,0,w,h)
  ctx.restore()
  const t=video.currentTime*1000,c=p.cues.find(x=>x.a<=t&&t<x.b)
  const sub=c&&(c.dst?.trim()||c.src?.trim())
  if(e.masks.length&&(!e.maskCueOnly||sub||c?.audio)){
    const temp=document.createElement('canvas')
    for(const b of e.masks){
      const [x,y,bw,bh]=editBox(b,w,h),factor=Math.max(1,14*w/g.ow)
      if(e.maskMode==='solid'){ctx.save();ctx.fillStyle=e.maskColor;ctx.fillRect(x,y,bw,bh);ctx.restore();continue}
      temp.width=Math.max(1,Math.floor(bw/factor));temp.height=Math.max(1,Math.floor(bh/factor))
      const tmp=temp.getContext('2d');tmp.drawImage(ctx.canvas,x,y,bw,bh,0,0,temp.width,temp.height)
      ctx.save();ctx.imageSmoothingEnabled=e.maskMode==='blur';ctx.drawImage(temp,x,y,bw,bh);ctx.restore()
    }
  }
  for(const logo of e.logos){
    const img=images.get(logo.id);if(!img)continue
    const [x,y,bw,bh]=editBox(logo,w,h),factor=Math.min(bw/img.width,bh/img.height)
    const iw=img.width*factor,ih=img.height*factor
    ctx.drawImage(img,x+(bw-iw)/2,y+(bh-ih)/2,iw,ih)
  }
  function text(value,x,y,percent,bg){
    if(!value)return
    const size=Math.max(1,Math.round(h*percent/100)), px=w*x/100,py=h*y/100,step=size*1.22
    ctx.save();ctx.font='bold '+size+'px "'+e.font+'",sans-serif';ctx.textAlign='center';ctx.textBaseline='bottom'
    const lines=[]
    for(const para of value.split('\n')){
      let line=''
      for(const word of para.split(/\s+/)){if(line&&ctx.measureText(line+' '+word).width>w*.92){lines.push(line);line=word}else line+=(line?' ':'')+word}
      lines.push(line)
    }
    ctx.lineJoin='round';ctx.lineWidth=Math.max(.1,size*e.outline/50);ctx.strokeStyle=e.outlineColor;ctx.fillStyle=e.color
    lines.forEach((line,i)=>{
      const yy=py-(lines.length-1-i)*step,tw=Math.min(w*.94,ctx.measureText(line).width)
      if(bg){ctx.save();ctx.globalAlpha=bg/100;ctx.fillStyle=e.bgColor;ctx.fillRect(px-tw/2-size*.15,yy-step,tw+size*.3,step+size*.1);ctx.restore()}
      if(e.outline)ctx.strokeText(line,px,yy,w*.94)
      ctx.fillText(line,px,yy,w*.94)
    });ctx.restore()
  }
  if(p.burn)text(sub,e.subX,e.subY,e.size,e.background)
  let offset=0
  for(const [a,b] of p.clips){if(t<a)break;if(t<b){offset+=t-a;break}offset+=b-a}
  let tx=e.textX,ty=e.textY
  if(e.textMotion==='scroll')tx=100-100*(offset%8000)/8000
  else if(e.textMotion==='bounce'){const f=(offset%8000)/4000;tx=ty=10+80*(f<=1?f:2-f)}
  text(e.text,tx,ty,e.textSize,0)
  if(bounds){ctx.save();ctx.strokeStyle='#ffb78a';ctx.lineWidth=2;ctx.setLineDash([8,5]);for(const box of [...e.masks,...e.logos])ctx.strokeRect(...editBox(box,w,h));ctx.restore()}
}
