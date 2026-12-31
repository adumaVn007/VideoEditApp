"""VideoEditApp desktop launcher. All requests are local and session-scoped."""
import sys, hashlib, json, os, re, secrets, shutil, signal, subprocess, tempfile, threading, time, uuid, webbrowser
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from media import ROOT,MEDIA,PROJECTS,OUTPUT,FLAGS,probe,media_file,check,srt,ffmpeg
import trends

BASE=Path(__file__).resolve().parent
TOKEN="/"+secrets.token_urlsafe(24)+"/"
guard=threading.Lock()
job={"busy":False}
worker=None
last_seen=time.monotonic()

def start(kind,p):
    global job,worker
    if kind not in ("transcribe","translate","render","outro","instagram","voice","merge","scan","tts","download","save_direct","instagram_media","import_download"):
        raise ValueError("Tác vụ không xác định.")
    if kind in ("instagram","download","save_direct","instagram_media"):
        if not isinstance(p,dict) or not isinstance(p.get("url"),str) or len(p["url"])>8192:
            raise ValueError("Link không hợp lệ.")
        p={"url":p["url"]}
    elif kind=="import_download":
        if not isinstance(p,dict) or not re.fullmatch(r"Download-[0-9a-f]{12}",str(p.get("folder",""))) or not re.fullmatch(r"Media-01\.(?:mp4|mov|webm|mkv|avi|flv)",str(p.get("file",""))):
            raise ValueError("Tệp đã tải không hợp lệ.")
        p={k:p[k] for k in ("folder","file")}
    elif kind=="tts":
        from media import standalone_voice
        standalone_voice(p)
    elif kind=="merge":
        if not isinstance(p,dict) or not isinstance(p.get("ids"),list) or not 2<=len(p["ids"])<=20:
            raise ValueError("Chọn 2–20 video.")
        for key in p["ids"]:media_file(key)
    else:
        check(p)
    with guard:
        if job["busy"]:
            raise ValueError("Một tác vụ khác đang chạy.")
        folder=tempfile.TemporaryDirectory(dir=ROOT)
        worker=subprocess.Popen([sys.executable,str(BASE/"media.py"),kind],cwd=folder.name,
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=FLAGS,
            start_new_session=os.name!="nt")
        job=dict(busy=True,status="Đang chuẩn bị…",id=uuid.uuid4().hex)
        threading.Thread(target=monitor,args=(worker,job,p,folder),daemon=True).start()
        return dict(job)

def monitor(proc,state,p,folder):
    try:
        with proc.stdin:
            proc.stdin.write(json.dumps(p).encode())
        for line in proc.stdout:
            if line.startswith(b"{"):
                state.update(json.loads(line))
        proc.wait()
    except Exception as e:
        state.setdefault("error",str(e))
        proc.wait()
    finally:
        proc.stdout.close()
        if "value" not in state and "error" not in state:
            state["error"]="Tác vụ bị gián đoạn. Kiểm tra bộ nhớ và các thư viện AI."
        try:
            folder.cleanup()
        finally:
            state["busy"]=False

def cancel():
    with guard:
        if job.get("busy") and worker.poll() is None:
            job["error"]="Đã hủy. Bản dựng vẫn được giữ."
            if os.name=="nt":
                subprocess.run(["taskkill","/PID",str(worker.pid),"/T","/F"],creationflags=FLAGS,capture_output=True)
            else:
                os.killpg(worker.pid,signal.SIGTERM)
    return {}

def list_projects():
    entries=[]
    for file in sorted(PROJECTS.glob("*.json"),reverse=True):
        try:
            p=json.loads(file.read_bytes())
            entries.append(dict(key=file.stem,title=p["title"],at=file.stat().st_mtime,missing=not (MEDIA/p["id"]).is_file()))
        except (ValueError,KeyError,OSError):
            continue
    return entries

def api(path,d):
    global last_seen
    last_seen=time.monotonic()
    if path=="info":
        return dict(folder=str(OUTPUT),youtube=bool(os.getenv("YOUTUBE_API_KEY")),busy=job.get("busy"),
                    trends=trends.load(),projects=list_projects())
    if path=="ping":
        return dict(trends=trends.load())
    if path=="trend":
        return trends.update(d)
    if path=="save":
        check(d)
        key=f"{time.time_ns()}-{uuid.uuid4().hex[:6]}"
        temp=PROJECTS/(key+".tmp")
        temp.write_text(json.dumps(dict(d,version=1),ensure_ascii=False),encoding="utf8")
        temp.rename(PROJECTS/(key+".json"))
        return dict(projects=list_projects())
    if path=="open":
        if not re.fullmatch(r"[0-9]+-[a-f0-9]{6}",d["key"]):
            raise ValueError("Mã bản lưu không hợp lệ.")
        p=json.loads((PROJECTS/(d["key"]+".json")).read_bytes())
        check(p)
        media_file(p["id"])
        return p
    if path=="srt":
        check(d)
        if not srt(d):
            raise ValueError("Không có phụ đề trong phần được giữ.")
        return dict(content=srt(d))
    if path=="folder":
        folder=OUTPUT
        if "album" in d:
            if not re.fullmatch(r"(?:Instagram|Download)-[0-9a-f]{12}",d["album"]):
                raise ValueError("Tên thư mục không hợp lệ.")
            folder=OUTPUT/d["album"]
            if not folder.is_dir():
                raise ValueError("Không tìm thấy thư mục ảnh.")
        if os.name=="nt":
            os.startfile(folder)
        else:
            subprocess.Popen(["open" if sys.platform=="darwin" else "xdg-open",str(folder)])
        return {}
    if path=="start":
        return start(d["kind"],d["p"])
    if path=="status":
        if job.get("id")!=d["id"]:
            raise ValueError("Tác vụ đã thay đổi.")
        return dict(job)
    if path=="cancel":
        return cancel()
    raise ValueError("Lệnh không hợp lệ.")

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def route(self):
        if self.headers.get("Host")!=self.server.address or not self.path.startswith(TOKEN):
            raise ValueError("Phiên không hợp lệ.")
        return urlsplit(self.path).path[len(TOKEN):]

    def headers_for(self,code,typ,length,more=None):
        self.send_response(code)
        self.send_header("Content-Type",typ)
        self.send_header("Content-Length",str(length))
        self.send_header("Cache-Control","no-store")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'")
        for k,v in (more or {}).items():
            self.send_header(k,v)
        self.end_headers()

    def respond(self,data,code=200):
        blob=json.dumps(data,ensure_ascii=False).encode()
        self.headers_for(code,"application/json; charset=utf-8",len(blob))
        self.wfile.write(blob)

    def do_GET(self):
        try:
            path=self.route() or "index.html"
            if path in ("index.html","style.css","app.js","browser.js","effects.js","editor-tools.js","mark.svg"):
                file=BASE/"ui"/path
                typ={"html":"text/html","js":"text/javascript","css":"text/css","svg":"image/svg+xml"}[file.suffix[1:]]+"; charset=utf-8"
            elif path.startswith("media/"):
                file=media_file(path[6:])
                typ="video/mp4"
            elif path.startswith("asset/"):
                file=media_file(path[6:])
                with file.open("rb") as f: head=f.read(12)
                typ=("image/png" if head.startswith(b"\x89PNG") else "image/jpeg" if head.startswith(b"\xff\xd8\xff")
                     else "image/webp" if head[:4]==b"RIFF" and head[8:12]==b"WEBP" else "audio/wav" if head[:4]==b"RIFF" and head[8:12]==b"WAVE"
                     else "audio/ogg" if head[:4]==b"OggS" else "audio/flac" if head[:4]==b"fLaC" else "audio/mp4" if head[4:8]==b"ftyp" else "audio/mpeg")
            elif re.fullmatch("exports/Voice-[a-f0-9]{16}[.]wav",path):
                file=OUTPUT/path[8:]
                typ="audio/wav"
            elif re.fullmatch("exports/VideoEdit-[a-f0-9]{16}[.]mp4",path):
                file=OUTPUT/path[8:]
                typ="video/mp4"
            elif re.fullmatch(r"downloads/(?:Instagram|Download)-[a-f0-9]{12}/(?:(?:Instagram|Media)-[0-9]{2}(?:-[0-9]{1,5}x[0-9]{1,5})?\.(?:jpg|png|webp|mp4|mov|webm|mkv|avi|flv)|Album\.zip)",path):
                file=OUTPUT/path[len("downloads/"):]
                typ={"jpg":"image/jpeg","png":"image/png","webp":"image/webp","mp4":"video/mp4","mov":"video/quicktime","webm":"video/webm","mkv":"video/x-matroska","avi":"video/x-msvideo","flv":"video/x-flv","zip":"application/zip"}[file.suffix[1:]]
            else:
                return self.send_error(404)
            size=file.stat().st_size
            start,end=0,size-1
            extra={"Accept-Ranges":"bytes"}
            if path.startswith("downloads/"):
                extra["Content-Disposition"]='attachment; filename="'+file.name+'"'
            r=re.fullmatch(r"bytes=(\d+)-(\d*)",self.headers.get("Range",""))
            if r:
                start=int(r[1])
                if r[2]:
                    end=min(end,int(r[2]))
                if start>end:
                    return self.headers_for(416,typ,0,{"Content-Range":f"bytes */{size}"})
                extra["Content-Range"]=f"bytes {start}-{end}/{size}"
            with file.open("rb") as f:
                f.seek(start)
                n=end-start+1
                self.headers_for(206 if r else 200,typ,n,extra)
                while n:
                    chunk=f.read(min(n,256*1024))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    n-=len(chunk)
        except (ConnectionError,BrokenPipeError):
            pass
        except (ValueError,OSError):
            self.send_error(404)

    def upload(self,length,kind):
        if length<1 or (kind=="image" and length>32*1024**2) or length>shutil.disk_usage(ROOT).free-32*1024**2:
            raise ValueError("Tệp trống hoặc không đủ dung lượng.")
        digest=hashlib.sha256()
        tmp=MEDIA/(uuid.uuid4().hex+".tmp")
        try:
            with tmp.open("xb") as out:
                while length:
                    data=self.rfile.read(min(length,1024*1024))
                    if not data:
                        raise ValueError("Nhập tệp bị gián đoạn.")
                    digest.update(data)
                    out.write(data)
                    length-=len(data)
            if kind=="image":
                from social import verify_image
                _,w,h=verify_image(tmp.read_bytes())
                if w*h>16777216:raise ValueError("Ảnh logo tối đa 16 triệu pixel.")
                meta=dict(size=f"{w}x{h}",kind="image")
            else:meta=probe(tmp,kind)
            if kind!="image" and (meta["duration"]>86400000 or meta["duration"]<=0):
                raise ValueError("Chỉ nhận tư liệu có thời lượng lớn hơn 0 và tối đa 24 giờ.")
            key=digest.hexdigest()
            if not (MEDIA/key).exists():
                tmp.rename(MEDIA/key)
            return dict(id=key,**meta)
        finally:
            tmp.unlink(missing_ok=True)

    def do_POST(self):
        try:
            path=self.route()
            if self.headers.get("X-VideoEdit")!="1" or self.headers.get("Origin","http://"+self.server.address)!="http://"+self.server.address:
                return self.send_error(403)
            size=int(self.headers.get("Content-Length","0"))
            if path in ("video","audio","image"):
                result=self.upload(size,path)
            elif 0<size<=16*1024**2:
                result=api(path,json.loads(self.rfile.read(size)))
            else:
                raise ValueError("Dữ liệu dự án không hợp lệ.")
            self.respond(result)
        except (ConnectionError,BrokenPipeError):
            pass
        except Exception as e:
            self.respond(dict(error=str(e)[:700]),400)

def background(server):
    while True:
        try:
            trends.update()
        except OSError:
            pass
        if time.monotonic()-last_seen>300 and not job["busy"] and "--headless" not in sys.argv:
            server.shutdown()
            return
        time.sleep(30)

def main():
    ffmpeg()
    server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    server.address="127.0.0.1:"+str(server.server_port)
    url="http://"+server.address+TOKEN
    threading.Thread(target=background,args=(server,),daemon=True).start()
    if "--headless" in sys.argv:
        print(url,flush=True)
    else:
        print("VideoEditApp · "+url+"\nGiữ cửa sổ này mở trong lúc dựng phim. Ctrl+C để thoát.",flush=True)
        edge=next((Path(os.getenv(k,"."))/"Microsoft/Edge/Application/msedge.exe" for k in
                   ["ProgramFiles(x86)","ProgramFiles","LOCALAPPDATA"] if (Path(os.getenv(k,"."))/"Microsoft/Edge/Application/msedge.exe").is_file()),None)
        if edge:
            subprocess.Popen([str(edge),"--app="+url])
        else:
            webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        cancel()
    finally:
        server.server_close()

if __name__=="__main__":
    main()
