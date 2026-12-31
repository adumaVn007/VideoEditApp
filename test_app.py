"""Run with python -m unittest -v. Uses an isolated home and no live API calls."""
import os,tempfile,unittest,time,subprocess,hashlib,threading,json,shutil,sys
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request,urlopen
from urllib.error import HTTPError

sandbox=tempfile.TemporaryDirectory()
os.environ["VIDEOEDIT_HOME"]=sandbox.name
import app,media,trends

class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http=app.ThreadingHTTPServer(("127.0.0.1",0),app.Handler)
        cls.http.address="127.0.0.1:"+str(cls.http.server_port)
        cls.url="http://"+cls.http.address+app.TOKEN
        threading.Thread(target=cls.http.serve_forever,daemon=True).start()
        cls.ff=media.ffmpeg()
        cls.source=media.ROOT/"sample.mp4"
        subprocess.run([cls.ff,"-loglevel","error","-f","lavfi","-i","testsrc2=size=320x180:rate=30:duration=10",
            "-f","lavfi","-i","anullsrc=channel_layout=stereo:sample_rate=48000:d=10","-c:a","aac","-c:v","libx264","-crf","12",cls.source],check=True)

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        sandbox.cleanup()

    def post(self,url,data):
        body=data if isinstance(data,bytes) else json.dumps(data).encode()
        with urlopen(Request(self.url+url,body,{"X-VideoEdit":"1"}),timeout=30) as r:
            return json.load(r)

    def setUp(self):
        data=self.post("video",self.source.read_bytes())
        self.p=dict(**data,title="Dự án",name="sample.mp4",clips=[[0,3000],[5000,10000]],original=90,dub=100,voice="none",target="vi",burn=False,
            cues=[dict(a=0,b=1500,src="Hello",dst="Xin chào"),dict(a=3500,b=4500,src="Cut"),dict(a=5000,b=6200,src="Kept")])

    def test_save_load_seek_srt(self):
        self.assertEqual(self.p["duration"],10000)
        self.assertTrue(self.p["audio"])
        result=self.post("save",self.p)
        key=result["projects"][0]["key"]
        self.assertEqual(self.post("open",dict(key=key)),dict(self.p,version=1))
        self.assertNotEqual(key,self.post("save",self.p)["projects"][0]["key"])
        txt=self.post("srt",self.p)["content"]
        self.assertIn("00:00:03,000 --> 00:00:04,200",txt)
        self.assertNotIn("Cut",txt)
        self.assertIn("Xin chào",txt)
        with urlopen(Request(self.url+"media/"+self.p["id"],headers={"Range":"bytes=5-35"})) as r:
            self.assertEqual(r.status,206)
            self.assertEqual(r.read(),self.source.read_bytes()[5:36])
        with self.assertRaises(HTTPError):
            urlopen(self.url+"../app.py")
        with self.assertRaises(HTTPError):
            self.post("open",dict(key="../app.py"))

    def test_export(self):
        result=self.post("start",dict(kind="render",p=self.p))
        deadline=time.time()+90
        while result["busy"] and time.time()<deadline:
            time.sleep(.2)
            result=self.post("status",dict(id=result["id"]))
        self.assertIn("value",result,result)
        file=media.OUTPUT/result["value"]["file"]
        self.assertTrue(result["value"]["audio"])
        self.assertEqual(result["value"]["duration"],8000)
        self.assertEqual(self.p["id"],hashlib.sha256(self.source.read_bytes()).hexdigest())
        def frames(file):
            raw=subprocess.check_output([self.ff,"-v","error","-i",file,"-an","-vf","scale=80:45","-pix_fmt","gray","-f","rawvideo","-"])
            return [raw[i:i+3600] for i in range(0,len(raw),3600)]
        actual,original=frames(file),frames(self.source)
        self.assertEqual(len(actual),240)
        for k in (0,1,88,89,90,91,120,238,239):
            correct=k if k<90 else k+60
            def error(j):
                return sum(abs(a-b) for a,b in zip(actual[k],original[j]))
            self.assertEqual(min(range(max(0,correct-2),min(300,correct+3)),key=error),correct)
            self.assertLess(error(correct)/3600,3)
        if os.getenv("QA_COPY"):
            shutil.copy(file,os.environ["QA_COPY"])

    def test_burn_and_dub(self):
        # A silence-only fixture exercises the manual recording path and mixer.
        audio=media.ROOT/"silence.wav"
        subprocess.run([self.ff,"-v","error","-i",self.source,"-t","1","-vn",audio],check=True)
        self.p["cues"][0]["audio"]=self.post("audio",audio.read_bytes())["id"]
        self.p["burn"]=True
        with tempfile.TemporaryDirectory(dir=media.ROOT) as folder:
            out=media.render(self.p,Path(folder))
        self.assertTrue(out["audio"])
        self.assertEqual(out["duration"],8000)

    def test_effects_voice_merge(self):
        import effects
        audio=media.ROOT/"tone.wav"
        logo=media.ROOT/"logo.png"
        subprocess.run([self.ff,"-v","error","-f","lavfi","-i","sine=frequency=500:duration=1","-c:a","pcm_s16le",audio],check=True)
        subprocess.run([self.ff,"-v","error","-f","lavfi","-i","color=c=red:s=64x64:d=0.1","-frames:v","1",logo],check=True)
        music=self.post("audio",audio.read_bytes())["id"]
        image=self.post("image",logo.read_bytes())["id"]
        self.p["effects"]=dict(ratio="1:1",resolution=720,zoom=120,mirror=True,background=50,
            masks=[dict(x=10,y=65,w=60,h=20)],maskCueOnly=True,
            logos=[dict(id=image,x=75,y=4,w=20,h=20)],music=dict(id=music),musicVolume=25,
            musicLoop=True,text="Custom",textY=20)
        self.p["burn"]=True
        self.p["cues"][0]["audio"]=music
        saved=self.post("save",self.p)["projects"][0]
        loaded=self.post("open",saved)
        self.assertEqual(loaded["effects"],self.p["effects"])
        with tempfile.TemporaryDirectory(dir=media.ROOT) as folder:
            result=media.render(loaded,Path(folder))
            voice=media.export_voice(loaded,Path(folder))
            merged=media.merge_videos(dict(ids=[self.p["id"],self.p["id"]]),Path(folder))
        self.assertEqual(result["size"],"720x720")
        self.assertEqual(result["duration"],8000)
        self.assertEqual(voice["duration"],8000)
        self.assertEqual(merged["duration"],20000)
        self.assertTrue(result["audio"])
        self.assertTrue(merged["audio"])
        frame=subprocess.check_output([self.ff,"-v","error","-ss","2","-i",media.OUTPUT/result["file"],"-frames:v","1","-vf","crop=8:8:610:90","-f","rawvideo","-pix_fmt","rgb24","-"])
        self.assertGreater(sum(frame[::3])/64,180)
        self.assertLess(sum(frame[1::3])/64,80)
        for bad in [dict(ratio="bad"),dict(text="a"*501),dict(masks=[dict(x=95,y=0,w=10,h=10)]),dict(font="bad;evil")]:
            with self.assertRaises(ValueError):effects.settings(dict(effects=bad))
        self.assertEqual(media.media_file(self.p["id"]).read_bytes(),self.source.read_bytes())

    def test_ocr_and_motion(self):
        import effects
        if not shutil.which("tesseract"):
            self.skipTest("Tesseract not installed")
        langs=subprocess.check_output(["tesseract","--list-langs"],text=True)
        if "eng" not in langs.splitlines():self.skipTest("English OCR not installed")
        source=media.ROOT/"text.mp4"
        subprocess.run([self.ff,"-v","error","-f","lavfi","-i","color=black:s=640x360:r=30:d=2","-vf",
            "drawtext=text=THIS IS A SUBTITLE:fontcolor=white:fontsize=34:x=(w-tw)/2:y=290",
            "-c:v","libx264",source],check=True)
        p=dict(self.p,**self.post("video",source.read_bytes()))
        p.update(clips=[[0,2000]],cues=[],effects=dict(text="Motion",textMotion="bounce",maskMode="solid",masks=[dict(x=5,y=70,w=90,h=28)],maskColor="#123456"))
        with tempfile.TemporaryDirectory(dir=media.ROOT) as folder:
            folder=Path(folder)
            result=media.run("scan",p,folder)
            self.assertIsNotNone(result["box"],result)
            self.assertGreater(result["box"]["y"],65)
            rendered=media.render(p,folder)
            self.assertIn(r"\move(",(folder/"styled.ass").read_text())
        self.assertEqual(rendered["duration"],2000)
        self.assertEqual(rendered["size"],"640x360")

    def test_tts_standalone_and_download(self):
        import downloads,io,email,wave
        class Voice:
            def synthesize_wav(self,text,out):
                out.setparams((1,2,24000,0,"NONE","NONE"));out.writeframes(b"\x01\x00"*12000)
        p=dict(voice="vi",duration=1000,cues=[dict(a=0,b=1000,src="Xin chào",dst="")])
        with tempfile.TemporaryDirectory(dir=media.ROOT) as folder,patch.object(media,"load_voice",return_value=Voice()):
            result=media.run("tts",p,Path(folder))
        self.assertEqual(result["duration"],1000)
        with wave.open(str(media.OUTPUT/result["file"]),"rb") as wav:self.assertEqual(wav.getnframes(),24000)
        with self.assertRaises(ValueError):downloads.validate_url("http://example.org/file.mp4")
        with self.assertRaises(ValueError):downloads.validate_url("https://127.0.0.1/file.mp4")
        response=io.BytesIO(self.source.read_bytes())
        response.headers=email.message.Message();response.headers["Content-Type"]="video/mp4";response.headers["Content-Length"]=str(len(response.getbuffer()))
        response.geturl=lambda:"https://example.org/file.mp4"
        fake=unittest.mock.MagicMock();fake.open.return_value=response
        with tempfile.TemporaryDirectory(dir=media.ROOT) as folder,patch.object(downloads,"validate_url",side_effect=lambda x:x),patch.object(downloads.urllib.request,"build_opener",return_value=fake):
            out=downloads.download_video("https://example.org/file.mp4",Path(folder))
        self.assertEqual(out["id"],self.p["id"])
        self.assertEqual(out["duration"],10000)

    def test_cancel_and_missing(self):
        p=self.p
        res=self.post("start",dict(kind="render",p=p))
        self.post("cancel",{})
        for _ in range(100):
            res=self.post("status",dict(id=res["id"]))
            if not res["busy"]:
                break
            time.sleep(.05)
        self.assertIn("error",res)
        p["id"]="0"*64
        saved=self.post("save",p)["projects"][0]
        self.assertTrue(saved["missing"])
        with self.assertRaises(HTTPError):
            self.post("open",saved)

    def test_clock_cache_error(self):
        trends.CACHE.unlink(missing_ok=True)
        with patch.object(trends,"search",return_value=[{"title":"a"}]) as fetch:
            a=trends.update(dict(query="game",provider="peer"),now=200000)
            self.assertEqual(a["due"],221600)
            self.assertEqual(trends.update(now=221599),a)
            self.assertEqual(fetch.call_count,1)
            trends.update(now=221600)
            self.assertEqual(fetch.call_count,2)
            fetch.side_effect=TimeoutError()
            b=trends.update(now=243200)
            self.assertTrue(b["error"])
            self.assertEqual(a["items"],b["items"])
            self.assertEqual(b["due"],244100)
            self.assertFalse(trends.update(dict(query="",provider="peer"))["query"])

    def test_search_adapters(self):
        row=dict(channel={"displayName":"a"},publishedAt="2026-01-01T00:00:00Z",url="https://example.org/a",name="a",views=543)
        with patch.object(trends,"fetch",return_value={"data":[row,dict(row,url="javascript:alert()"),dict(row,views=999)]}):
            self.assertEqual([r["views"] for r in trends.search("topic","peer",1767225600)],[999,543])
        key="abcdefghijk"
        with patch.dict(os.environ,YOUTUBE_API_KEY="test"),patch.object(trends,"fetch",side_effect=[
            {"items":[{"id":{"videoId":key},"snippet":{"title":"a","publishedAt":"2026-01-01","channelTitle":"ch"}}]},
            {"items":[{"id":key,"statistics":{"viewCount":"123"}}]}]):
            self.assertEqual(trends.search("topic","youtube",1767225600)[0]["views"],123)

    def test_translation_adapter(self):
        fake=unittest.mock.MagicMock()
        import io
        fake.open.return_value.__enter__.side_effect=lambda:io.BytesIO(b'{"response":"Xin chao"}')
        with patch.object(media,"build_opener",return_value=fake):
            self.assertEqual(media.translate(self.p)["translations"],["Xin chao"]*3)
        self.assertEqual(fake.open.call_args.args[0].full_url,"http://127.0.0.1:11434/api/generate")


    def test_outro_and_export(self):
        import social
        video=media.ROOT/"card.mp4"
        subprocess.run([self.ff,"-v","error","-i",self.source,"-vf",
            "drawbox=color=black:t=fill:enable='gte(t,8)',drawbox=x=120:y=84:w=80:h=12:color=white:t=fill:enable='gte(t,8)'",
            "-c:v","libx264","-c:a","copy",video],check=True)
        p=dict(self.p,**self.post("video",video.read_bytes()))
        p["cues"].append(dict(a=8100,b=9200,src="End card"))
        state=self.post("start",dict(kind="outro",p=p))
        for _ in range(200):
            if not state["busy"]:
                break
            time.sleep(.05)
            state=self.post("status",dict(id=state["id"]))
        self.assertEqual(state.get("value"),dict(cut=8000),state)
        self.assertEqual(social.suggest_end(self.p),dict(cut=None))
        p["clips"][-1][1]=state["value"]["cut"]
        saved=self.post("save",p)["projects"][0]
        loaded=self.post("open",saved)
        self.assertNotIn("End card",self.post("srt",loaded)["content"])
        with tempfile.TemporaryDirectory(dir=media.ROOT) as folder:
            result=media.render(loaded,Path(folder))
        self.assertEqual(result["duration"],6000)
        self.assertTrue(result["audio"])
        raw=subprocess.check_output([self.ff,"-v","error","-i",media.OUTPUT/result["file"],
            "-vf","scale=48:48","-pix_fmt","gray","-f","rawvideo","-"])
        self.assertEqual(len(raw),180*2304)
        self.assertGreater(sum(raw[-2304:])/2304,60)
        self.assertEqual(media.media_file(p["id"]).read_bytes(),video.read_bytes())

    def test_instagram_album(self):
        import social
        base="https://scontent.cdninstagram.com/"
        def poster(w,h):
            return subprocess.check_output([self.ff,"-v","error","-f","lavfi","-i",
                f"testsrc2=size={w}x{h}:rate=1:duration=1","-frames:v","1","-c:v","mjpeg","-f","image2pipe","-"])
        small,large=poster(100,100),poster(1440,1800)
        album={"code":"Example","carousel_media":[
            {"image_versions2":{"candidates":[{"width":100,"height":100,"url":base+"small"},
                                             {"width":1440,"height":1800,"url":base+"large"}]}},
            {"media_type":2,"display_url":base+"video"},
            {"display_resources":[{"src":base+"broken","config_width":500,"config_height":500},
                                  {"src":base+"small","config_width":100,"config_height":100}]}
        ]}
        page=('<script type="application/json">'+json.dumps([album,{"code":"Other","display_url":base+"other"}])+'</script>').encode()
        def fake(url,image=False):
            if image:
                return {base+"small":small,base+"large":large,base+"broken":b"not image"}[url]
            self.assertEqual(url,"https://www.instagram.com/p/Example/")
            return page
        with patch.object(social,"fetch",side_effect=fake),tempfile.TemporaryDirectory(dir=media.ROOT) as folder:
            out=social.download_photos("https://instagram.com/p/Example/?igsh=discard",Path(folder))
        self.assertEqual(out["failed"],0)
        self.assertEqual([r["width"] for r in out["photos"]],[1440,100])
        for item,raw in zip(out["photos"],[large,small]):
            self.assertEqual((media.OUTPUT/out["folder"]/item["file"]).read_bytes(),raw)

    def test_instagram_mixed_album_downloads(self):
        import social,zipfile
        base="https://scontent.cdninstagram.com/"
        raw=subprocess.check_output([self.ff,"-v","error","-f","lavfi","-i","testsrc2=size=160x120:rate=1:duration=1","-frames:v","1","-c:v","mjpeg","-f","image2pipe","-"])
        video=self.source.read_bytes()
        page=('<script type="application/json">'+json.dumps({"code":"AlbumCode","carousel_media":[
            {"display_url":base+"photo","dimensions":{"width":160,"height":120}},
            {"media_type":2,"video_versions":[{"url":base+"movie","width":320,"height":180}]},
            {"media_type":2}
        ]})+'</script>').encode()
        def get(url,image=False):
            if image:return raw
            self.assertEqual(url,"https://www.instagram.com/p/AlbumCode/")
            return page
        def get_video(url,target,validator=None):
            self.assertEqual(url,base+"movie");target.write_bytes(video)
            return "","video/mp4"
        with patch.object(social,"fetch",side_effect=get),patch("downloads.fetch_file",side_effect=get_video),tempfile.TemporaryDirectory(dir=media.ROOT) as tmp:
            result=social.download_instagram("https://instagram.com/p/AlbumCode/?igsh=abc",Path(tmp))
        self.assertEqual(result["failed"],1)
        self.assertFalse(result["cover_only"])
        self.assertEqual([f["kind"] for f in result["files"]],["image","video"])
        self.assertEqual([f["file"] for f in result["files"]],["Instagram-01.jpg","Instagram-02.mp4"])
        for f,expected in zip(result["files"],(raw,video)):
            with urlopen(self.url+"downloads/"+result["folder"]+"/"+f["file"]) as r:
                self.assertIn("attachment",r.headers["Content-Disposition"])
                self.assertEqual(r.read(),expected)
        with zipfile.ZipFile(media.OUTPUT/result["folder"]/result["archive"]) as z:
            self.assertEqual(z.namelist(),["Instagram-01.jpg","Instagram-02.mp4"])
            self.assertEqual(z.read("Instagram-02.mp4"),video)
        with self.assertRaises(HTTPError):urlopen(self.url+"downloads/"+result["folder"]+"/../sample.mp4")

    def test_instagram_cloud_budget(self):
        import social
        base="https://scontent.cdninstagram.com/"
        raw=subprocess.check_output([self.ff,"-v","error","-f","lavfi","-i","testsrc2=size=160x120:rate=1:duration=1","-frames:v","1","-c:v","mjpeg","-f","image2pipe","-"])
        page=('<script type="application/json">'+json.dumps({"code":"AlbumCode","carousel_media":[
            {"display_url":base+"photo","dimensions":{"width":160,"height":120}},
            {"media_type":2,"video_url":base+"video"}]})+'</script>').encode()
        def get(url,image=False):return raw if image else page
        caps=[]
        def get_video(url,target,validator=None,max_size=None):
            caps.append(max_size)
            raise ValueError("Video exceeds budget")
        with patch.object(social,"fetch",side_effect=get),patch("downloads.fetch_file",side_effect=get_video),tempfile.TemporaryDirectory(dir=media.ROOT) as tmp:
            result=social.download_instagram("https://instagram.com/p/AlbumCode/",Path(tmp),max_total=len(raw)+100,max_video=300,max_variants=2)
        self.assertEqual(caps,[100])
        self.assertEqual(result["failed"],1)
        self.assertEqual(len(result["files"]),1)
        self.assertEqual(result["files"][0]["bytes"],len(raw))

    def test_reel_metadata_and_share_redirect(self):
        import social,io
        from email.message import Message
        h=Message();h["Location"]="https://www.instagram.com/share/reel/Next/"
        h2=Message();h2["Location"]="https://www.instagram.com/reel/ReelCode/?igsh=discard"
        with patch.object(social,"build_opener") as opener:
            opener.return_value.open.side_effect=[HTTPError("https://www.instagram.com/share/reel/First/",302,"Found",h,io.BytesIO()),HTTPError("https://www.instagram.com/share/reel/Next/",302,"Found",h2,io.BytesIO())]
            self.assertEqual(social.post_link("https://instagram.com/share/reel/First/?igsh=abc"),("https://www.instagram.com/reel/ReelCode/","ReelCode"))
        with patch.object(social,"fetch",return_value=b'<meta property="og:video" content="https://scontent.cdninstagram.com/movie"><meta property="og:image" content="https://scontent.cdninstagram.com/cover">'):
            photos,videos,album=social.media_groups("https://instagram.com/reel/ReelCode/")
            self.assertEqual(photos,{})
            self.assertIn("https://scontent.cdninstagram.com/movie",videos[1])
        with patch.object(social,"fetch",return_value=b'<meta property="og:image" content="https://scontent.cdninstagram.com/cover">'):
            photos,videos,_=social.media_groups("https://instagram.com/reel/ReelCode/")
            self.assertEqual(photos,{})
            self.assertEqual(videos,{1:{}})

    def test_save_direct_image_and_bad_response(self):
        import downloads,io,email
        raw=subprocess.check_output([self.ff,"-v","error","-f","lavfi","-i","testsrc2=size=100x100:rate=1:duration=1","-frames:v","1","-c:v","mjpeg","-f","image2pipe","-"])
        def response(data,ctype,length=None):
            r=io.BytesIO(data);r.headers=email.message.Message()
            r.headers["Content-Type"]=ctype
            r.headers["Content-Length"]=str(len(data) if length is None else length)
            r.geturl=lambda:"https://example.org/photo.jpg"
            return r
        for data,ctype,length,valid in [(raw,"image/jpeg",None,True),(b"<html>login</html>","text/html",None,False),
                (b"<html>login</html>","image/jpeg",None,False),(raw,"image/jpeg",len(raw)+1,False)]:
            with tempfile.TemporaryDirectory(dir=media.ROOT) as tmp,patch.object(downloads,"validate_url",side_effect=lambda x:x),patch.object(downloads.urllib.request,"build_opener") as opener:
                opener.return_value.open.return_value=response(data,ctype,length)
                if not valid:
                    with self.assertRaises(ValueError):downloads.save_direct("https://example.org/photo.jpg",Path(tmp))
                else:
                    out=downloads.save_direct("https://example.org/photo.jpg",Path(tmp))
                    self.assertEqual(out["files"][0]["width"],100)
                    with urlopen(self.url+"downloads/"+out["folder"]+"/Media-01.jpg") as r:
                        self.assertEqual(r.headers.get_content_type(),"image/jpeg");self.assertEqual(r.read(),raw)

    def test_save_direct_original_and_import(self):
        import downloads,io,email
        raw=self.source.read_bytes()
        response=io.BytesIO(raw)
        response.headers=email.message.Message()
        response.headers["Content-Type"]="video/mp4";response.headers["Content-Length"]=str(len(raw))
        response.geturl=lambda:"https://example.org/movie.mp4"
        with tempfile.TemporaryDirectory(dir=media.ROOT) as tmp,patch.object(downloads,"validate_url",side_effect=lambda x:x),patch.object(downloads.urllib.request,"build_opener") as opener:
            opener.return_value.open.return_value=response
            result=downloads.save_direct(response.geturl(),Path(tmp))
        item=result["files"][0]
        self.assertEqual(item["file"],"Media-01.mp4")
        self.assertEqual(item["bytes"],len(raw))
        path="downloads/"+result["folder"]+"/"+item["file"]
        with urlopen(Request(self.url+path,headers={"Range":"bytes=0-15"})) as r:
            self.assertEqual(r.status,206);self.assertEqual(r.read(),raw[:16])
        with urlopen(self.url+path) as r:self.assertEqual(r.read(),raw)
        with tempfile.TemporaryDirectory(dir=media.ROOT) as tmp:
            opened=media.run("import_download",dict(folder=result["folder"],file=item["file"]),Path(tmp))
        self.assertEqual(opened["id"],self.p["id"])
        self.assertEqual((media.OUTPUT/result["folder"]/item["file"]).read_bytes(),raw)
        with self.assertRaises(ValueError):app.start("import_download",dict(folder="../Media",file="x"))

    def test_instagram_public_metadata_and_validation(self):
        import social
        page=b'<meta content="https://scontent.fbcdn.net/a?a=1&amp;b=2" property="og:image">'
        url="https://www.instagram.com/p/Example/"
        with patch.object(social,"fetch",side_effect=[page,b""]):
            self.assertEqual(social.photo_groups(url),{1:{"https://scontent.fbcdn.net/a?a=1&b=2":0}})
        with patch.object(social,"fetch",return_value=b"<html>Login</html>"):
            with self.assertRaises(ValueError):
                social.photo_groups(url)
        for bad in ["http://instagram.com/p/Test","https://instagram.com.evil.com/p/Test",
                    "https://127.0.0.1/p/Test","https://instagram.com@evil.com/p/Test",
                    "https://instagram.com:8000/p/Test","https://instagram.com/accounts/login/"]:
            with self.assertRaises(ValueError):
                social.photo_groups(bad)
        for bad in ["file:///a.jpg","http://a.fbcdn.net/a","https://a.fbcdn.net.evil.com/a",
                    "https://localhost/b","https://x@a.fbcdn.net/"]:
            self.assertFalse(social.valid_url(bad,True))
        with self.assertRaises(ValueError):
            social.verify_image(b"<html>")
        with self.assertRaises(HTTPError):
            self.post("folder",dict(album="../Media"))

if __name__=="__main__":
    unittest.main()
