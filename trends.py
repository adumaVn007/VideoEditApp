"""One opt-in search, refreshed every six hours. No private media is sent."""
from datetime import datetime,timezone,timedelta
import html,json,os,re,time,uuid
from urllib.parse import urlencode,urlsplit
from urllib.request import Request,urlopen
from media import ROOT

CACHE=ROOT/"trends.json"
LOCK=ROOT/"trends.lock"
INTERVAL=6*3600

def load():
    return json.loads(CACHE.read_bytes()) if CACHE.exists() else dict(query="",provider="peer",at=0,due=0,items=[],error="")

def fetch(base,params,key=None):
    headers={"User-Agent":"VideoEditApp/0.1"}
    if key:
        params=dict(params,key=key)
    with urlopen(Request(base+"?"+urlencode(params),headers=headers),timeout=20) as response:
        return json.load(response)

def search(q,provider,now):
    since=(datetime.fromtimestamp(now,timezone.utc)-timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
    items=[]
    if provider=="youtube":
        key=os.getenv("YOUTUBE_API_KEY")
        if not key:
            raise ValueError("Chưa đặt YOUTUBE_API_KEY trên máy. Hoặc chọn PeerTube.")
        base="https://www.googleapis.com/youtube/v3/"
        result=fetch(base+"search",dict(part="snippet",type="video",q=q,regionCode="VN",
            order="viewCount",publishedAfter=since,maxResults=20,safeSearch="strict"),key)
        for row in result["items"]:
            id_=row["id"]["videoId"]
            if not re.fullmatch("[a-zA-Z0-9_-]{11}",id_):
                continue
            s=row["snippet"]
            items.append(dict(title=html.unescape(s["title"]),channel=s["channelTitle"],date=s["publishedAt"],
                url="https://www.youtube.com/watch?v="+id_,id=id_))
        if items:
            stats=fetch(base+"videos",dict(part="statistics",id=",".join(x["id"] for x in items)),key)
            counts={r["id"]:int(r["statistics"]["viewCount"]) for r in stats["items"] if "viewCount" in r.get("statistics",{})}
            for x in items:
                x["views"]=counts.get(x["id"])
    else:
        data=fetch("https://sepiasearch.org/api/v1/search/videos",dict(search=q,sort="-views",startDate=since,count=50,nsfw="false"))
        for r in data["data"]:
            url=r.get("url","")
            u=urlsplit(url)
            if u.scheme!="https" or not u.hostname or u.username or r.get("nsfw") or r["publishedAt"][:10]<since[:10]:
                continue
            items.append(dict(title=r["name"],url=url,channel=r["channel"]["displayName"],date=r["publishedAt"],views=int(r["views"])))
    return sorted(items,key=lambda r:r["views"] or 0,reverse=True)[:20]

def update(config=None,now=None):
    now=int(time.time() if now is None else now)
    if LOCK.exists() and time.time()-LOCK.stat().st_mtime>180:
        LOCK.unlink(missing_ok=True)
    try:
        LOCK.touch(exist_ok=False)
    except FileExistsError:
        if config is not None:
            raise ValueError("Đang cập nhật. Thử lại sau vài giây.")
        return load()
    try:
        data=load()
        if config is None:
            if not data["query"] or now<data["due"]:
                return data
        else:
            q=config["query"].strip()
            provider=config["provider"]
            if len(q)>100 or provider not in ("peer","youtube"):
                raise ValueError("Kiểm tra nguồn và từ khóa, tối đa 100 ký tự.")
            if q!=data["query"] or provider!=data["provider"] or not q:
                data=dict(query=q,provider=provider,at=0,due=0,items=[],error="")
        if data["query"]:
            try:
                rows=search(data["query"],data["provider"],now)
                data.update(at=now,due=now+INTERVAL,items=rows,error="")
            except Exception as exc:
                msg="Không kết nối được nguồn. Kiểm tra mạng, API hoặc hạn mức."
                if isinstance(exc,ValueError) and "YOUTUBE_API_KEY" in str(exc):
                    msg=str(exc)
                data.update(error=msg+" Lần thử tiếp theo sau 15 phút khi ứng dụng mở.",due=now+900)
                if now-data["at"]>7*86400:
                    data.update(items=[],at=0)
        tmp=ROOT/(uuid.uuid4().hex+".tmp")
        tmp.write_text(json.dumps(data),encoding="utf8")
        tmp.replace(CACHE)
        return data
    finally:
        LOCK.unlink(missing_ok=True)

if __name__=="__main__":
    update()
