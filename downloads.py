"""Authorized direct media URLs only; no login, site extraction, or bypass."""
import hashlib, ipaddress, socket, urllib.request, urllib.parse, shutil, uuid, re

MAX_SIZE=2*1024**3

def validate_url(url):
    if not isinstance(url,str) or len(url)>8192 or re.search(r"[\s\\\x00-\x1f]",url):raise ValueError("URL quá dài hoặc không hợp lệ.")
    u=urllib.parse.urlsplit(url)
    if u.scheme!="https" or not u.hostname or u.username is not None or u.password is not None or u.port not in (None,443):
        raise ValueError("Chỉ hỗ trợ URL HTTPS tải tệp công khai, cổng 443.")
    try: addresses=socket.getaddrinfo(u.hostname,443,type=socket.SOCK_STREAM)
    except OSError as err:raise ValueError("Không phân giải được máy chủ tải video.") from err
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError("Không cho phép địa chỉ nội bộ hoặc không công khai.")
    return url

def fetch_file(url, target, validator=None, max_size=MAX_SIZE):
    """Stream a public HTTPS file; never forward cookies or credentials."""
    from media import progress
    validator=validator or validate_url
    validator(url)
    class Redirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,req,fp,code,msg,headers,newurl):
            validator(newurl)
            return super().redirect_request(req,fp,code,msg,headers,newurl)
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),Redirect())
    request=urllib.request.Request(url,headers={"User-Agent":"VideoEditApp/0.4","Accept":"image/*,video/*,application/octet-stream","Accept-Encoding":"identity"})
    digest=hashlib.sha256();total=0;reported=0
    with opener.open(request,timeout=45) as response, target.open("xb") as out:
        validator(response.geturl())
        ctype=response.headers.get_content_type()
        if not (ctype.startswith(("image/","video/")) or ctype=="application/octet-stream"):
            raise ValueError("Link trả về trang web, không phải tệp ảnh/video trực tiếp.")
        length=response.headers.get("Content-Length")
        if length is not None and (not length.isdigit() or int(length)<=0):
            raise ValueError("Kích thước tệp không hợp lệ.")
        if ctype.startswith("image/"):max_size=min(max_size,32*1024**2)
        cap=min(max_size,max(0,shutil.disk_usage(target.parent).free-64*1024**2))
        if length and int(length)>cap:raise ValueError("Tệp vượt giới hạn hoặc thiếu dung lượng.")
        while True:
            chunk=response.read(1024*1024)
            if not chunk:break
            total+=len(chunk)
            if total>cap:raise ValueError("Tệp vượt giới hạn hoặc thiếu dung lượng.")
            digest.update(chunk);out.write(chunk)
            if total-reported>=4*1024**2:
                progress(f"Đã tải {total//1024**2} MiB");reported=total
        if not total or (length and total!=int(length)):raise ValueError("Tải tệp bị gián đoạn hoặc tệp trống.")
    return digest.hexdigest(),ctype

def inspect_file(target):
    from media import probe
    with target.open("rb") as f: head=f.read(16)
    if head.startswith((b"\xff\xd8\xff",b"\x89PNG\r\n\x1a\n")) or head[:4]==b"RIFF" and head[8:12]==b"WEBP":
        from social import verify_image
        if target.stat().st_size>32*1024**2:raise ValueError("Ảnh vượt 32 MiB.")
        ext,w,h=verify_image(target.read_bytes())
        return dict(kind="image",ext=ext,width=w,height=h)
    if head[4:8]==b"ftyp":
        ext="mov" if head[8:12]==b"qt  " else "mp4"
    elif head.startswith(b"\x1aE\xdf\xa3"):
        with target.open("rb") as f: header=f.read(4096)
        ext="webm" if b"webm" in header else "mkv"
    elif head[:4]==b"RIFF" and head[8:12]==b"AVI ":ext="avi"
    elif head.startswith(b"FLV"):ext="flv"
    else:raise ValueError("Chỉ nhận JPG, PNG, WebP, MP4/MOV, WebM/MKV, AVI hoặc FLV trực tiếp.")
    info=probe(target)
    if not 0<info["duration"]<=86400000:raise ValueError("Video tối đa 24 giờ.")
    return dict(**info,ext=ext)

def download_video(url,folder):
    from media import MEDIA
    target=folder/"download"
    key,_=fetch_file(url,target)
    info=inspect_file(target)
    if info["kind"]!="video":raise ValueError("Link không trả về video.")
    if not (MEDIA/key).exists():target.rename(MEDIA/key)
    return dict(id=key,**info)

def save_direct(url,folder):
    from media import OUTPUT
    from urllib.error import HTTPError, URLError
    target=folder/"source"
    try:
        key,_=fetch_file(url,target)
        info=inspect_file(target)
    except HTTPError as err:
        raise ValueError(f"Máy chủ từ chối tải (HTTP {err.code}). Hãy kiểm tra link công khai.") from err
    except (URLError,TimeoutError) as err:
        raise ValueError("Không kết nối được máy chủ tải tệp. Kiểm tra mạng hoặc link hết hạn.") from err
    batch=folder/"files";batch.mkdir()
    name="Media-01."+info.pop("ext")
    size=target.stat().st_size
    target.rename(batch/name)
    dest=OUTPUT/("Download-"+uuid.uuid4().hex[:12]);batch.rename(dest)
    return dict(folder=dest.name,files=[dict(file=name,bytes=size,**info)],failed=0)
