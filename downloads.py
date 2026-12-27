"""Authorized direct video URLs only; no login, site extraction, or bypass."""
import hashlib, ipaddress, socket, urllib.request, urllib.parse, shutil

MAX_SIZE=2*1024**3

def validate_url(url):
    if not isinstance(url,str) or len(url)>2048:raise ValueError("URL quá dài hoặc không hợp lệ.")
    u=urllib.parse.urlsplit(url)
    if u.scheme!="https" or not u.hostname or u.username or u.password or u.port not in (None,443):
        raise ValueError("Chỉ hỗ trợ URL HTTPS tải tệp công khai, cổng 443.")
    try: addresses=socket.getaddrinfo(u.hostname,443,type=socket.SOCK_STREAM)
    except OSError as err:raise ValueError("Không phân giải được máy chủ tải video.") from err
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError("Không cho phép địa chỉ nội bộ hoặc không công khai.")
    return url

class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        validate_url(newurl)
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def download_video(url,folder):
    from media import MEDIA,probe,progress
    url=validate_url(url)
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),SafeRedirect())
    request=urllib.request.Request(url,headers={"User-Agent":"VideoEditApp/0.3","Accept":"video/*,application/octet-stream"})
    target=folder/"download"
    digest=hashlib.sha256();total=0;reported=0
    with opener.open(request,timeout=45) as response, target.open("xb") as out:
        validate_url(response.geturl())
        ctype=response.headers.get_content_type()
        if not (ctype.startswith("video/") or ctype=="application/octet-stream"):
            raise ValueError("Link không trả về tệp video trực tiếp. Không hỗ trợ link trang xem.")
        length=response.headers.get("Content-Length")
        cap=min(MAX_SIZE,max(0,shutil.disk_usage(folder).free-64*1024**2))
        if length and int(length)>cap:raise ValueError("Video vượt giới hạn 2 GiB hoặc thiếu dung lượng.")
        while True:
            chunk=response.read(1024*1024)
            if not chunk:break
            total+=len(chunk)
            if total>cap:raise ValueError("Video vượt giới hạn hoặc thiếu dung lượng.")
            digest.update(chunk);out.write(chunk)
            if total-reported>=4*1024**2:
                progress(f"Đã tải {total//1024**2} MiB"+(f" / {int(length)//1024**2} MiB" if length else ""));reported=total
        if length and total!=int(length):raise ValueError("Tải video bị gián đoạn.")
    # Sniff ordinary containers, reject HTML/playlists and manifests masquerading as video.
    with target.open("rb") as f: head=f.read(16)
    if not (head[4:8]==b"ftyp" or head.startswith(b"\x1aE\xdf\xa3") or head[:4]==b"RIFF" and head[8:12]==b"AVI " or head.startswith(b"FLV")):
        raise ValueError("Chỉ nhận MP4/MOV, WebM/MKV, AVI hoặc FLV trực tiếp.")
    info=probe(target)
    if not 0<info["duration"]<=86400000:raise ValueError("Video tối đa 24 giờ.")
    key=digest.hexdigest()
    if not (MEDIA/key).exists():target.rename(MEDIA/key)
    return dict(id=key,**info)
