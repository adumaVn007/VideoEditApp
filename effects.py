"""Non-destructive composition settings shared with ui/effects.js (percent units)."""
import re
from pathlib import Path

RATIOS={"source":None,"16:9":16/9,"9:16":9/16,"4:3":4/3,"1:1":1}
FONTS=("Arial","Verdana","Tahoma","Georgia","DejaVu Sans")
DEFAULT=dict(ratio="source",resolution=0,zoom=100,panX=50,panY=50,mirror=False,
             font="Arial",size=5,color="#ffffff",outlineColor="#000000",outline=10,
             background=0,bgColor="#000000",subX=50,subY=92,
             masks=[],maskCueOnly=False,maskMode="pixel",maskColor="#000000",logos=[],text="",textX=50,textY=12,textSize=5,textMotion="static",
             music=None,musicVolume=25,musicLoop=True)

def settings(p):
    e=p.get("effects",{})
    if not isinstance(e,dict): raise ValueError("Hiệu ứng không hợp lệ.")
    e={**DEFAULT,**e}
    def integer(k,lo,hi,obj=e):
        if type(obj.get(k)) is not int or not lo<=obj[k]<=hi:
            raise ValueError("Giá trị hiệu ứng không hợp lệ: "+k)
    if e["ratio"] not in RATIOS or e["resolution"] not in (0,720,1080,1440):
        raise ValueError("Tỷ lệ hoặc độ phân giải không hợp lệ.")
    if e["font"] not in FONTS: raise ValueError("Font không hỗ trợ.")
    for k,lo,hi in [("zoom",100,250),("panX",0,100),("panY",0,100),("size",2,15),
                    ("outline",0,25),("background",0,100),("subX",5,95),("subY",5,98),
                    ("textX",5,95),("textY",5,98),("textSize",2,15),("musicVolume",0,100)]:
        integer(k,lo,hi)
    for k in ("mirror","maskCueOnly","musicLoop"):
        if type(e[k]) is not bool: raise ValueError("Hiệu ứng không hợp lệ: "+k)
    if e["maskMode"] not in ("pixel","blur","solid") or e["textMotion"] not in ("static","scroll","bounce"):
        raise ValueError("Kiểu hiệu ứng không hợp lệ.")
    for k in ("color","outlineColor","bgColor","maskColor"):
        if not isinstance(e[k],str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",e[k]):
            raise ValueError("Màu không hợp lệ.")
    if not isinstance(e["text"],str) or len(e["text"])>500: raise ValueError("Chữ tùy chỉnh tối đa 500 ký tự.")
    def key(k):
        if not isinstance(k,str) or not re.fullmatch("[a-f0-9]{64}",k): raise ValueError("Mã tư liệu hiệu ứng không hợp lệ.")
    if e["music"] is not None:
        if not isinstance(e["music"],dict): raise ValueError("Nhạc không hợp lệ.")
        key(e["music"].get("id"))
    for k in ("masks","logos"):
        if not isinstance(e[k],list) or len(e[k])>6: raise ValueError("Tối đa 6 vùng hoặc logo.")
        for box in e[k]:
            if not isinstance(box,dict): raise ValueError("Vùng không hợp lệ.")
            for axis in ("x","y"): integer(axis,0,98,box)
            for axis in ("w","h"): integer(axis,2,100,box)
            if box["x"]+box["w"]>100 or box["y"]+box["h"]>100: raise ValueError("Vùng vượt khung hình.")
            if k=="logos": key(box.get("id"))
    return e

def even(n): return max(2,int(n)//2*2)

def geometry(w,h,e):
    ratio=RATIOS[e["ratio"]] or w/h
    cw,ch=min(w,h*ratio),min(h,w/ratio)
    cw,ch=even(cw*100/e["zoom"]),even(ch*100/e["zoom"])
    x,y=int((w-cw)*e["panX"]/100),int((h-ch)*e["panY"]/100)
    if e["resolution"]:
        ow,oh=even(e["resolution"]*max(1,ratio)),even(e["resolution"]*max(1,1/ratio))
    elif e["ratio"]=="source":
        ow,oh=(w+1)//2*2,(h+1)//2*2
    else:
        ow,oh=even(min(w,h*ratio)),even(min(h,w/ratio))
    return x,y,cw,ch,ow,oh

def box_pixels(box,w,h):
    x,y=int(box["x"]*w/100),int(box["y"]*h/100)
    return x,y,max(1,min(w-x,int(box["w"]*w/100))),max(1,min(h-y,int(box["h"]*h/100)))

def ass_color(rgb,opacity=100):
    return "&H%02X%s%s%s"%(round(255*(100-opacity)/100),rgb[5:7],rgb[3:5],rgb[1:3])

def ass_time(ms):
    n=ms//10
    return f"{n//360000}:{n//6000%60:02}:{n//100%60:02}.{n%100:02}"

def ass_text(text):
    # Treat editing text as plain text, not user-supplied ASS tags.
    return text.replace("\\","＼").replace("{","｛").replace("}","｝").replace("\r","").replace("\n",r"\N")

def write_ass(file,e,w,h,rows,duration,burn):
    size=max(1,round(h*e["size"]/100))
    custom_size=max(1,round(h*e["textSize"]/100))
    def style(name,fs,bg):
        outline=max(0,fs*e["outline"]/100)
        return f"Style: {name},{e['font']},{fs},{ass_color(e['color'])},&H000000FF,{ass_color(e['bgColor'],bg) if bg else ass_color(e['outlineColor'])},&H00000000,-1,0,0,0,100,100,0,0,{3 if bg else 1},{outline:.2f},0,2,12,12,0,1"
    lines=["[Script Info]","ScriptType: v4.00+","WrapStyle: 0",f"PlayResX: {w}",f"PlayResY: {h}","ScaledBorderAndShadow: yes",
           "[V4+ Styles]","Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
           style("Sub",size,e["background"]),style("Custom",custom_size,0),
           "[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    def event(a,b,sty,x,y,t,move=None):
        if b<=a or not t:return
        # Alignment 2: anchor center/bottom, same as the canvas.
        start=f"{round(w*x/100)},{round(h*y/100)}"
        motion=f"\\pos({start})" if move is None else f"\\move({start},{round(w*move[0]/100)},{round(h*move[1]/100)})"
        lines.append(f"Dialogue: 0,{ass_time(a)},{ass_time(b)},{sty},,0,0,0,,{{\\an2{motion}}}{ass_text(t)}")
    if burn:
        for c in rows:event(c["a"],c["b"],"Sub",e["subX"],e["subY"],c["text"])
    if e["text"]:
        if e["textMotion"]=="static":event(0,duration,"Custom",e["textX"],e["textY"],e["text"])
        else:
            period=8000 if e["textMotion"]=="scroll" else 4000
            for i,a in enumerate(range(0,duration,period)):
                b=min(duration,a+period);f=(b-a)/period
                if e["textMotion"]=="scroll":x,y,xx,yy=100,e["textY"],0,e["textY"]
                elif i%2==0:x,y,xx,yy=10,10,90,90
                else:x,y,xx,yy=90,90,10,10
                event(a,b,"Custom",x,y,e["text"],(x+(xx-x)*f,y+(yy-y)*f))
    Path(file).write_text("\n".join(lines)+"\n",encoding="utf-8")

def video_filters(e,w,h,rows,duration,burn,folder,media_file,args,graph):
    x,y,cw,ch,ow,oh=geometry(w,h,e)
    graph.append(f"[vv]crop={cw}:{ch}:{x}:{y}:exact=1"+(",hflip" if e["mirror"] else "")+f",scale={ow}:{oh},setsar=1[base]")
    label="base"
    spans=[c for c in rows if c["text"] or c.get("audio")]
    enable=""
    if e["maskCueOnly"]:
        # Use closed-up timeline, not source timestamps.
        enable=":enable='"+("+".join(f"gte(t,{c['a']/1000:.3f})*lt(t,{c['b']/1000:.3f})" for c in spans) or "0")+"'"
    for i,box in enumerate(e["masks"]):
        x,y,bw,bh=box_pixels(box,ow,oh)
        if min(bw,bh)<4:continue
        if e["maskMode"]=="solid":
            graph.append(f"[{label}]drawbox=x={x}:y={y}:w={bw}:h={bh}:color=0x{e['maskColor'][1:]}:t=fill{enable}[mask{i}]")
            label=f"mask{i}";continue
        # Pixelation or low-resolution blur, valid even for small regions.
        dw,dh=max(1,bw//14),max(1,bh//14)
        graph.extend([f"[{label}]split[keep{i}][crop{i}]",f"[crop{i}]crop={bw}:{bh}:{x}:{y}:exact=1,scale={dw}:{dh},scale={bw}:{bh}:flags={'neighbor' if e['maskMode']=='pixel' else 'bilinear'}[blur{i}]",
                      f"[keep{i}][blur{i}]overlay={x}:{y}{enable}[mask{i}]"])
        label=f"mask{i}"
    for i,box in enumerate(e["logos"]):
        x,y,bw,bh=box_pixels(box,ow,oh)
        index=sum(arg=="-i" for arg in args)
        args.extend(["-i",media_file(box["id"])])
        graph.extend([f"[{index}:v]format=rgba,scale={bw}:{bh}:force_original_aspect_ratio=decrease,setsar=1,pad={bw}:{bh}:(ow-iw)/2:(oh-ih)/2:color=black@0[logo{i}]",
                      f"[{label}][logo{i}]overlay={x}:{y}:eof_action=repeat[withlogo{i}]"])
        label=f"withlogo{i}"
    if (burn and any(c["text"] for c in rows)) or e["text"]:
        write_ass(folder/"styled.ass",e,ow,oh,rows,duration,burn)
        graph.append(f"[{label}]ass=styled.ass[video]")
    else:graph.append(f"[{label}]null[video]")
    return ow,oh

def detect_subtitle_band(p,folder,source,info,ffmpeg,progress):
    """Sample retained frames, return an optional bottom text box, never edit automatically."""
    import csv, io, shutil, subprocess
    exe=shutil.which("tesseract")
    if not exe:raise ValueError("Chưa cài Tesseract OCR. Cài Tesseract và thêm vào PATH, hoặc vẽ vùng thủ công.")
    lang=p.get("ocrLanguage","eng")
    if lang not in ("eng","vie","chi_sim","chi_tra","jpn","kor"):raise ValueError("Ngôn ngữ OCR không hợp lệ.")
    langs=subprocess.run([exe,"--list-langs"],capture_output=True,text=True,timeout=10)
    if lang not in langs.stdout.splitlines():raise ValueError("Thiếu gói ngôn ngữ OCR "+lang+". Hãy cài traineddata tương ứng.")
    e=settings(p);w,h=map(int,info["size"].split("x"))
    x,y,cw,ch,ow,oh=geometry(w,h,e)
    factor=min(1,960/max(ow,oh))
    sw,sh=even(ow*factor),even(oh*factor)
    durations=[b-a for a,b in p["clips"]];total=sum(durations)
    boxes=[]
    for i in range(7):
        time=(i+.5)*total/7
        for (a,b),length in zip(p["clips"],durations):
            if time<length:time+=a;break
            time-=length
        progress(f"Quét vùng phụ đề {i+1}/7 · OCR cục bộ")
        frame=folder/"ocr.png";frame.unlink(missing_ok=True)
        vf=f"crop={cw}:{ch}:{x}:{y}:exact=1"+(",hflip" if e["mirror"] else "")+f",scale={sw}:{sh},crop={sw}:{sh//2}:0:{sh//2}"
        result=subprocess.run([ffmpeg(),"-nostdin","-v","error","-y","-ss",f"{time/1000:.3f}","-i",str(source),"-frames:v","1","-vf",vf,str(frame)],capture_output=True,timeout=30)
        if result.returncode or not frame.exists():continue
        result=subprocess.run([exe,str(frame),"stdout","-l",lang,"--psm","11","tsv"],capture_output=True,text=True,encoding="utf8",errors="replace",timeout=40)
        if result.returncode:continue
        words=[]
        for row in csv.DictReader(io.StringIO(result.stdout),delimiter="\t"):
            try:
                if float(row["conf"])<45 or len(row["text"].strip())<1:continue
                xx,yy,bw,bh=(int(row[k]) for k in ("left","top","width","height"))
                if bh<6 or bw<3:continue
                words.append((xx,yy+sh//2,bw,bh))
            except (KeyError,ValueError,TypeError):continue
        if not words:continue
        # Pick the bottom-most line, collect horizontally adjacent words.
        anchor=max(words,key=lambda b:b[1]+b[3]/2)
        line=[b for b in words if abs((b[1]+b[3]/2)-(anchor[1]+anchor[3]/2))<=max(b[3],anchor[3])*1.2]
        lo=min(b[0] for b in line);hi=max(b[0]+b[2] for b in line)
        if hi-lo<sw*.10:continue
        boxes.append((lo,min(b[1] for b in line),hi,max(b[1]+b[3] for b in line)))
    if len(boxes)<2:return dict(box=None,samples=len(boxes))
    # Union of detections around median center height, ignore outliers.
    median=sorted((b[1]+b[3])/2 for b in boxes)[len(boxes)//2]
    boxes=[b for b in boxes if abs((b[1]+b[3])/2-median)<sh*.12]
    if len(boxes)<2:return dict(box=None,samples=len(boxes))
    x=max(0,int(min(b[0] for b in boxes)*100/sw)-2);y=max(0,int(min(b[1] for b in boxes)*100/sh)-2)
    right=min(100,int(max(b[2] for b in boxes)*100/sw)+3);bottom=min(100,int(max(b[3] for b in boxes)*100/sh)+3)
    return dict(box=dict(x=x,y=y,w=right-x,h=bottom-y),samples=len(boxes))
