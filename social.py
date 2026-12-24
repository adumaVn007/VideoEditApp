"""Local end-card suggestion and downloads from public Instagram post pages."""
import json
import re
import subprocess
import time
import uuid
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from media import FLAGS, OUTPUT, check, ffmpeg, media_file, progress


def suggest_end(p):
    """Look for a sustained dark card with bright central details after a cut."""
    check(p)
    first, end = p["clips"][-1]
    start = max(first, end - 6500)
    if end - start < 700:
        return {"cut": None}
    progress("Đang kiểm tra các khung hình cuối trên máy…")
    # Keep presentation timestamps, including for variable-rate clips.
    result = subprocess.run([
        ffmpeg(), "-nostdin", "-hide_banner", "-nostats", "-ss", f"{start/1000:.3f}",
        "-i", str(media_file(p["id"])), "-t", f"{(end-start)/1000:.3f}",
        "-map", "0:V:0", "-an", "-vf", "scale=48:48,format=gray,showinfo",
        "-frames:v", "1200", "-fps_mode", "passthrough", "-f", "rawvideo", "-"
    ], capture_output=True, creationflags=FLAGS, timeout=45)
    pts = re.findall(rb"\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:([0-9.eE+-]+)", result.stderr)
    size = 48 * 48
    n = len(result.stdout) // size
    if result.returncode or n < 3 or n >= 1200 or len(pts) < n:
        return {"cut": None}
    frames = []
    for i in range(n):
        t = start + int(float(pts[i]) * 1000 + 1e-5)
        if t >= end:
            break
        frame = result.stdout[i*size:(i+1)*size]
        dark = sum(x < 54 for x in frame) >= .87 * size
        detail = sum(x > 138 for x in frame[9*48:40*48]) >= 4
        frames.append((t, dark, detail, frame))
    if not frames or end - frames[-1][0] > 250:
        return {"cut": None}
    # Tail can fade to black. Only suggest a point after a real scene change.
    for i in range(len(frames)-1, 0, -1):
        t, dark, _, pixels = frames[i]
        if not dark or end-t > 5500 or t-first < 100:
            break
        if end-t < 550:
            continue
        previous = frames[i-1][3]
        if sum(abs(a-b) for a,b in zip(pixels,previous)) < size * 18:
            continue
        tail = frames[i:]
        if sum(row[2] for row in tail) >= len(tail) * .35:
            return {"cut": t}
    return {"cut": None}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def valid_url(url, image=False):
    if not isinstance(url, str) or len(url) > 8192 or re.search(r'[\s\\\x00-\x1f]', url):
        return False
    try:
        u = urlsplit(url)
        if u.scheme != "https" or u.username is not None or u.port not in (None, 443):
            return False
        host = u.hostname or ""
        if not re.fullmatch(r"[a-z0-9.-]+",host):
            return False
        if image:
            return host.endswith((".cdninstagram.com", ".fbcdn.net"))
        return host in ("instagram.com","www.instagram.com","m.instagram.com")
    except ValueError:
        return False


def fetch(url, image=False):
    limit = (32 if image else 8) * 1024**2
    opener = build_opener(ProxyHandler({}), NoRedirect())
    deadline = time.monotonic()+35
    for _ in range(4):
        if not valid_url(url, image):
            raise ValueError("Địa chỉ ngoài Instagram hoặc CDN ảnh.")
        req = Request(url, headers={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                                   "Accept":"image/jpeg,image/png,image/webp" if image else "text/html",
                                   "Accept-Encoding":"identity"})
        try:
            response = opener.open(req, timeout=12)
        except HTTPError as err:
            with err:
                if err.code in (301,302,303,307,308) and err.headers.get("Location"):
                    url = urljoin(url,err.headers["Location"])
                    if not image and "/accounts/login" in url:
                        raise ValueError("Instagram yêu cầu đăng nhập. Chỉ hỗ trợ bài công khai truy cập được.")
                    continue
                if err.code in (401,403,429):
                    raise ValueError("Instagram đang giới hạn truy cập. Hãy thử lại sau.")
                raise ValueError(f"Không tải được nội dung Instagram (HTTP {err.code}).")
        with response:
            data = bytearray()
            while chunk := response.read(128*1024):
                data.extend(chunk)
                if len(data)>limit or time.monotonic()>deadline:
                    raise ValueError("Tệp vượt giới hạn dung lượng hoặc thời gian tải.")
            return bytes(data)
    raise ValueError("Liên kết chuyển hướng quá nhiều lần.")


class PostPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.scripts = []
        self.covers = []
        self.script = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.script = tag == "script"
        if tag == "img" and "EmbeddedMediaImage" in (attrs.get("class") or "").split():
            self.covers.append((attrs.get("src"),attrs.get("width"),attrs.get("height")))
            for option in (attrs.get("srcset") or "").split(","):
                pieces = option.strip().split()
                if len(pieces)==2 and pieces[1].endswith("w"):
                    self.covers.append((pieces[0],pieces[1][:-1],None))
        if tag == "meta":
            self.meta[attrs.get("property") or attrs.get("name")] = attrs.get("content","")

    def handle_data(self, data):
        if self.script and ("image_versions2" in data or "display_url" in data or "shortcode_media" in data):
            self.scripts.append(data.strip())

    def handle_endtag(self, tag):
        if tag == "script":
            self.script = False


def post_nodes(text, code):
    # Match only the requested post. Ignore profiles and recommended posts.
    decoder = json.JSONDecoder()
    try:
        root = json.loads(text)
    except (ValueError, RecursionError):
        root = None
        match = re.search(r"(?:window\._sharedData\s*=|__additionalDataLoaded\([^,]+,)\s*", text)
        if match:
            try:
                root = decoder.raw_decode(text, match.end())[0]
            except (ValueError,RecursionError):
                pass
    pending = [root]
    while pending:
        obj = pending.pop()
        if isinstance(obj,list):
            pending.extend(obj)
        elif isinstance(obj,dict):
            if obj.get("shortcode")==code or obj.get("code")==code:
                yield obj
            pending.extend(obj.values())
        elif isinstance(obj,str) and obj.startswith("{") and code in obj and len(obj)>50:
            try:
                pending.append(json.loads(obj))
            except (ValueError,RecursionError):
                pass


def variants(item):
    if item.get("is_video") or item.get("media_type")==2 or item.get("__typename")=="GraphVideo":
        return []
    dims = item.get("dimensions") or {}
    values = [(item.get("display_url"),dims.get("width"),dims.get("height"))]
    for row in item.get("display_resources") or []:
        values.append((row.get("src"),row.get("config_width"),row.get("config_height")))
    for row in (item.get("image_versions2") or {}).get("candidates") or []:
        values.append((row.get("url"),row.get("width"),row.get("height")))
    return values


def collect(html, code, groups):
    page = PostPage()
    page.feed(html.decode("utf8","replace"))
    def add(index, values):
        for url,w,h in values:
            if valid_url(url,True):
                area = int(w or 0)*int(h or 0) if all(str(x).isdigit() and len(str(x))<=6 for x in (w,h)) else 0
                group = groups.setdefault(index,{})
                group[url] = max(area,group.get(url,0))
    album = video = False
    for script in page.scripts:
        for obj in post_nodes(script,code):
            children = obj.get("carousel_media") or [e["node"] for e in (obj.get("edge_sidecar_to_children") or {}).get("edges",[]) if e.get("node")]
            if children:
                album = True
                for idx,child in enumerate(children[:20],1):
                    add(idx,variants(child))
            elif obj.get("is_video") or obj.get("media_type")==2 or obj.get("__typename")=="GraphVideo":
                video = True
            else:
                add(1,variants(obj))
    tags = page.meta
    if not album and not video and not tags.get("og:video") and not tags.get("og:type","").startswith("video"):
        add(1,page.covers)
        add(1,[(tags.get("og:image"),tags.get("og:image:width"),tags.get("og:image:height"))])
    return album,video


def photo_groups(link):
    if valid_url(link,True):
        return {1:{link:0}}
    if not valid_url(link):
        raise ValueError("Hãy dán link https://www.instagram.com/p/… của bài ảnh công khai.")
    path = urlsplit(link).path
    if re.fullmatch(r"/share/(?:p/)?[A-Za-z0-9_-]{3,64}/?",path):
        try:
            response = build_opener(ProxyHandler({}), NoRedirect()).open(
                Request("https://www.instagram.com"+path),timeout=12)
        except HTTPError as err:
            with err:
                target = urljoin("https://www.instagram.com/",err.headers.get("Location",""))
                if err.code not in (301,302,303,307,308) or not valid_url(target):
                    raise ValueError("Hãy mở link chia sẻ rồi sao chép link bài /p/…")
                path = urlsplit(target).path
        else:
            response.close()
            raise ValueError("Hãy mở link chia sẻ rồi sao chép link bài /p/…")
    match = re.fullmatch(r"/(?:[A-Za-z0-9_.]+/)?p/([A-Za-z0-9_-]{3,40})/?",path)
    if not match:
        raise ValueError("Cần liên kết bài ảnh /p/… trên Instagram.")
    code = match[1]
    base = "https://www.instagram.com/p/"+code+"/"
    groups = {}
    album,video = collect(fetch(base),code,groups)
    if not album and not video:
        # A normal post page sometimes exposes only a cover in Open Graph.
        extra = {}
        try:
            more,movie = collect(fetch(base+"embed/captioned/"),code,extra)
        except (ValueError,OSError):
            more = movie = False
        if more or movie:
            groups = extra
        elif extra:
            for url,area in extra.get(1,{}).items():
                group = groups.setdefault(1,{})
                group[url] = max(group.get(url,0),area)
    if not groups:
        raise ValueError("Không thấy ảnh công khai. Bài có thể chứa video, đã ẩn hoặc yêu cầu đăng nhập.")
    return groups


def verify_image(data):
    if data.startswith(b"\xff\xd8\xff"):
        ext,fmt = "jpg","jpeg_pipe"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        ext,fmt = "png","png_pipe"
    elif data[:4]==b"RIFF" and data[8:12]==b"WEBP":
        ext,fmt = "webp","webp_pipe"
    else:
        raise ValueError("Không nhận được ảnh JPEG, PNG hoặc WebP.")
    # Decode from stdin, with an explicit image format and no network protocols.
    result = subprocess.run([ffmpeg(),"-hide_banner","-xerror","-protocol_whitelist","pipe",
        "-f",fmt,"-i","pipe:0","-frames:v","1","-f","null","-"],
        input=data, capture_output=True,creationflags=FLAGS,timeout=20)
    dims = re.search(rb"Video:.*?\b(\d{1,5})x(\d{1,5})\b",result.stderr)
    if result.returncode or not dims:
        raise ValueError("Không giải mã được ảnh.")
    return ext,int(dims[1]),int(dims[2])


def download_photos(link, folder):
    progress("Đang đọc bài ảnh công khai…")
    try:
        groups = photo_groups(link.strip())
    except OSError:
        raise ValueError("Không kết nối được Instagram. Kiểm tra mạng rồi thử lại.")
    pending = []
    for i,(index,choices) in enumerate(sorted(groups.items()),1):
        progress(f"Đang tải và kiểm tra ảnh {i} / {len(groups)}…")
        # Prefer largest advertised size. Also compare unlabelled images by actual pixels.
        best = None
        for url,area in sorted(choices.items(), key=lambda pair:-pair[1])[:20]:
            if best and area and area <= best[0]:
                continue
            try:
                data = fetch(url,True)
                ext,w,h = verify_image(data)
            except (OSError,ValueError,subprocess.TimeoutExpired):
                continue
            if best is None or w*h > best[0]:
                best = w*h,ext,w,h,data
        if best:
            _,ext,w,h,data = best
            name = f"Instagram-{index:02}-{w}x{h}.{ext}"
            (folder/name).write_bytes(data)
            pending.append(dict(file=name,width=w,height=h))
    if not pending:
        raise ValueError("Không tải được ảnh hợp lệ. Link có thể đã hết hạn hoặc Instagram đã giới hạn truy cập.")
    dest = OUTPUT/("Instagram-"+uuid.uuid4().hex[:12])
    batch = folder/"photos"
    batch.mkdir()
    for item in pending:
        (folder/item["file"]).rename(batch/item["file"])
    batch.rename(dest)
    return dict(folder=dest.name,photos=pending,failed=len(groups)-len(pending))
