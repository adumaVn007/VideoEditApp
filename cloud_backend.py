"""Private-key protected cloud downloader. No desktop editor or project API."""
import hmac
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

BASE=Path(__file__).resolve().parent
ORIGIN="https://adumavn007.github.io"
TTL=600
TIMEOUT=240
MAX_JOBS=3
MIMES={"jpg":"image/jpeg","png":"image/png","webp":"image/webp","mp4":"video/mp4",
       "mov":"video/quicktime","webm":"video/webm","mkv":"video/x-matroska",
       "avi":"video/x-msvideo","flv":"video/x-flv","zip":"application/zip"}
TOKEN_PATTERN=r"[a-f0-9]{48}"
FILE_PATTERN=r"(?:Instagram-[0-9]{2}\.(?:jpg|png|webp|mp4|mov|webm|mkv|avi|flv)|Album\.zip)"
POST_PATH=r"/(?:(?:[A-Za-z0-9_.]+/)?(?:p|reel|tv)/[A-Za-z0-9_-]{3,40}|share/(?:(?:p|reel|tv)/)?[A-Za-z0-9_-]{3,64})/?"

def post_url(raw):
    if not isinstance(raw,str) or len(raw)>2048 or re.search(r"[\s\\\x00-\x1f]",raw):
        raise ValueError("Link Instagram không hợp lệ.")
    try:
        u=urlsplit(raw)
        if (u.scheme!="https" or u.hostname not in ("instagram.com","www.instagram.com","m.instagram.com")
                or u.username is not None or u.password is not None or u.port not in (None,443)
                or not re.fullmatch(POST_PATH,u.path)):
            raise ValueError
    except ValueError:
        raise ValueError("Chỉ nhận link bài Instagram công khai /p/, /reel/, /tv/ hoặc /share/.") from None
    # No tracking fragments or arbitrary query parameters forwarded.
    return "https://www.instagram.com"+u.path

def terminate(proc):
    if proc.poll() is not None:return
    try:
        if os.name=="nt":proc.kill()
        else:os.killpg(proc.pid,signal.SIGKILL)
    except ProcessLookupError:pass

class Jobs:
    def __init__(self,root=None,ttl=TTL,timeout=TIMEOUT):
        self.root=Path(root or tempfile.mkdtemp(prefix="ved-cloud-"))
        self.root.mkdir(parents=True,exist_ok=True)
        self.ttl,self.timeout=ttl,timeout
        self.lock=threading.Lock()
        self.items={}

    def purge(self):
        now=time.monotonic()
        with self.lock:
            for key,state in list(self.items.items()):
                if not state["busy"] and now-state["finished"]>self.ttl:
                    shutil.rmtree(state["root"],ignore_errors=True)
                    del self.items[key]

    def launch(self,url):
        url=post_url(url)
        self.purge()
        with self.lock:
            if any(s["busy"] for s in self.items.values()):
                raise RuntimeError("Máy chủ đang tải một bài khác. Thử lại sau.")
            # Failed jobs hold no files; make room without locking out retries.
            for old,previous in list(self.items.items()):
                if len(self.items)<MAX_JOBS:break
                if not previous["busy"] and "error" in previous:del self.items[old]
            if len(self.items)>=MAX_JOBS:
                raise RuntimeError("Máy chủ đã đạt giới hạn tệp tạm. Chờ 10 phút rồi thử lại.")
            if shutil.disk_usage(self.root).free<512*1024**2:
                raise RuntimeError("Máy chủ thiếu dung lượng tạm.")
            key=secrets.token_hex(24)
            root=self.root/key
            work=root/"work";work.mkdir(parents=True)
            state={"busy":True,"status":"Đang chuẩn bị…","root":root,"cancelled":False}
            self.items[key]=state
            try:
                env={k:v for k,v in os.environ.items() if k!="MEDIA_ACCESS_KEY"}
                env["VIDEOEDIT_HOME"]=str(root)
                env["PYTHONUNBUFFERED"]="1"
                proc=subprocess.Popen([sys.executable,str(BASE/"cloud_worker.py")],cwd=work,env=env,
                    stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                    start_new_session=os.name!="nt")
                state["proc"]=proc
                proc.stdin.write(json.dumps({"url":url}).encode());proc.stdin.close()
            except Exception:
                if state.get("proc"):terminate(state["proc"])
                del self.items[key];shutil.rmtree(root,ignore_errors=True)
                raise RuntimeError("Không khởi động được tác vụ tải.")
            threading.Thread(target=self.monitor,args=(state,proc),daemon=True).start()
            return key

    def monitor(self,state,proc):
        expired=threading.Event()
        def timeout():
            expired.set();terminate(proc)
        timer=threading.Timer(self.timeout,timeout);timer.daemon=True;timer.start()
        result=None;error=None
        try:
            for line in proc.stdout:
                try:obj=json.loads(line)
                except (ValueError,UnicodeError):continue
                with self.lock:
                    if isinstance(obj.get("status"),str):state["status"]=obj["status"][:200]
                if isinstance(obj.get("value"),dict):result=obj["value"]
                if isinstance(obj.get("error"),str):error=obj["error"]
            proc.wait()
        except Exception:
            error="Tác vụ bị gián đoạn."
        finally:
            timer.cancel();terminate(proc);proc.wait();proc.stdout.close()
            with self.lock:
                if state["cancelled"]:error="Đã hủy tải."
                elif expired.is_set():error="Đã hết thời gian tải (4 phút). Thử bài ít mục hơn."
                elif proc.returncode!=0 or not result:error=error or "Không nhận được tệp hợp lệ."
                if error:
                    state["error"]=error[:500]
                    shutil.rmtree(state["root"],ignore_errors=True)
                else:
                    state["value"]=result
                    shutil.rmtree(state["root"]/"work",ignore_errors=True)
                state["busy"]=False
                state["finished"]=time.monotonic()

    def get(self,key):
        self.purge()
        with self.lock:
            state=self.items.get(key)
            if not state:raise KeyError
            return {field:state[field] for field in ("busy","status","error","value") if field in state}

    def cancel(self,key):
        self.purge()
        with self.lock:
            state=self.items.get(key)
            if not state:raise KeyError
            if state["busy"]:
                state["cancelled"]=True
                terminate(state["proc"])

    def file(self,key,name):
        self.purge()
        with self.lock:
            state=self.items.get(key)
            if not state or state["busy"] or "error" in state:raise KeyError
            data=state["value"]
            allowed={f["file"] for f in data["files"]}
            if data.get("archive"):allowed.add(data["archive"])
            folder=data.get("folder","")
            if name not in allowed or not re.fullmatch(r"Instagram-[a-f0-9]{12}",folder):raise KeyError
            path=state["root"]/"Exports"/folder/name
            if not path.is_file():raise KeyError
            # Open under lock, so expiry cannot race with opening the file.
            return path.open("rb"),path.stat().st_size

class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def log_message(self,*args):
        # Do not log access keys, user links, or signed file URLs.
        pass

    def send_common(self,code,typ,size,extra=None):
        self.send_response(code)
        self.send_header("Content-Type",typ)
        self.send_header("Content-Length",str(size))
        self.send_header("Cache-Control","no-store")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Content-Type-Options","nosniff")
        if self.headers.get("Origin")==self.server.origin:
            self.send_header("Access-Control-Allow-Origin",self.server.origin)
            self.send_header("Vary","Origin")
        for k,v in (extra or {}).items():self.send_header(k,v)
        self.end_headers()

    def json(self,data,code=200):
        raw=json.dumps(data,ensure_ascii=False).encode()
        self.send_common(code,"application/json; charset=utf-8",len(raw))
        self.wfile.write(raw)

    def origin_ok(self):
        return self.headers.get("Origin") in (None,self.server.origin)

    def authorized(self):
        # Key lives in Render env only, never the Git repository or URL.
        supplied=self.headers.get("Authorization","")
        return hmac.compare_digest(supplied.encode(),("Bearer "+self.server.access_key).encode())

    def do_OPTIONS(self):
        if not self.origin_ok() or not self.path.startswith("/api/instagram/"):
            return self.json({"error":"Nguồn yêu cầu không hợp lệ."},403)
        self.send_common(204,"text/plain",0,{"Access-Control-Allow-Methods":"GET, POST, OPTIONS",
            "Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Max-Age":"600"})

    def do_POST(self):
        try:
            if not self.origin_ok() or not self.authorized():return self.json({"error":"Mã truy cập backend không hợp lệ."},403)
            if self.path=="/api/instagram/start":
                length=int(self.headers.get("Content-Length","0"))
                if not 0<length<=4096:return self.json({"error":"Dữ liệu quá lớn hoặc trống."},400)
                data=json.loads(self.rfile.read(length))
                if not isinstance(data,dict):raise ValueError("Dữ liệu không hợp lệ.")
                key=self.server.jobs.launch(data.get("url"))
                return self.json({"id":key,"busy":True},202)
            if match:=re.fullmatch(r"/api/instagram/cancel/("+TOKEN_PATTERN+")",self.path):
                self.server.jobs.cancel(match[1]);return self.json({"cancelled":True})
            self.json({"error":"Không tìm thấy API."},404)
        except ValueError as exc:self.json({"error":str(exc)[:300]},400)
        except KeyError:self.json({"error":"Tác vụ đã hết hạn."},404)
        except RuntimeError as exc:self.json({"error":str(exc)},429)
        except (OSError,ConnectionError,TimeoutError):pass

    def do_GET(self):
        try:
            if self.path=="/healthz":return self.json({"ok":True,"service":"videoeditapp-media","version":1})
            if match:=re.fullmatch(r"/api/instagram/status/("+TOKEN_PATTERN+")",self.path):
                if not self.origin_ok() or not self.authorized():return self.json({"error":"Mã truy cập backend không hợp lệ."},403)
                return self.json(self.server.jobs.get(match[1]))
            if match:=re.fullmatch(r"/api/instagram/file/("+TOKEN_PATTERN+r")/("+FILE_PATTERN+")",self.path):
                stream,size=self.server.jobs.file(*match.groups())
                name=match[2];typ=MIMES[name.rsplit(".",1)[-1]]
                with stream:
                    self.send_common(200,typ,size,{"Content-Disposition":'attachment; filename="'+name+'"'})
                    shutil.copyfileobj(stream,self.wfile,256*1024)
                return
            self.json({"error":"Không tìm thấy API."},404)
        except KeyError:self.json({"error":"Tệp đã hết hạn hoặc không tồn tại."},404)
        except (OSError,ConnectionError,TimeoutError):pass

def make_server(host,port,key,origin=ORIGIN,jobs=None):
    if not isinstance(key,str) or len(key)<24:raise ValueError("MEDIA_ACCESS_KEY phải có ít nhất 24 ký tự ngẫu nhiên.")
    server=ThreadingHTTPServer((host,port),Handler)
    server.access_key=key
    server.origin=origin
    server.jobs=jobs or Jobs()
    return server

def main():
    server=make_server("0.0.0.0",int(os.environ.get("PORT","10000")),os.environ.get("MEDIA_ACCESS_KEY",""))
    def cleaner():
        while True:
            time.sleep(30);server.jobs.purge()
    threading.Thread(target=cleaner,daemon=True).start()
    try:server.serve_forever()
    finally:
        server.server_close()
        shutil.rmtree(server.jobs.root,ignore_errors=True)

if __name__=="__main__":
    main()
