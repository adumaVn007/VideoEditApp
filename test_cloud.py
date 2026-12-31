"""Run with python -m unittest -v test_cloud. Real HTTP, fixture worker (offline)."""
import io
import json
import os
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import cloud_backend as cloud

class CloudTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.key="test-fixture-key-not-for-deploy"
        self.job=cloud.Jobs(self.root/"jobs",ttl=5,timeout=5)
        self.server=cloud.make_server("127.0.0.1",0,self.key,jobs=self.job)
        self.base="http://127.0.0.1:"+str(self.server.server_port)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()

    def tearDown(self):
        self.server.shutdown();self.server.server_close()
        for state in self.job.items.values():
            if state.get("busy"):cloud.terminate(state["proc"])
        self.thread.join()
        self.temp.cleanup()

    def call(self,path,data=None,key=True,origin=cloud.ORIGIN,method=None):
        headers={"User-Agent":"Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"}
        if key:headers["Authorization"]="Bearer "+self.key
        if origin:headers["Origin"]=origin
        body=None if data is None else json.dumps(data).encode()
        if body:headers["Content-Type"]="application/json"
        return urlopen(Request(self.base+path,data=body,headers=headers,method=method),timeout=10)

    def assert_status(self,code,*args,**kwargs):
        with self.assertRaises(HTTPError) as exc:self.call(*args,**kwargs)
        self.assertEqual(exc.exception.code,code)

    def fixture_worker(self,slow=False):
        # Generated test assets, not downloaded third-party content.
        ff=shutil.which("ffmpeg")
        if not ff:self.skipTest("FFmpeg not installed")
        img=self.root/"picture.jpg";vid=self.root/"movie.mp4"
        subprocess.run([ff,"-v","error","-f","lavfi","-i","testsrc2=size=160x120:rate=1:duration=1","-frames:v","1","-c:v","mjpeg",str(img)],check=True)
        subprocess.run([ff,"-v","error","-f","lavfi","-i","testsrc2=size=160x120:rate=10:duration=1","-c:v","libx264","-pix_fmt","yuv420p",str(vid)],check=True)
        (self.root/"cloud_worker.py").write_text('''import sys,os,json,time,shutil,zipfile
from pathlib import Path
assert "MEDIA_ACCESS_KEY" not in os.environ
data=json.load(sys.stdin)
print(json.dumps({"status":"Fixture media"}),flush=True)
'''+("time.sleep(20)\n" if slow else "")+f'''
dest=Path(os.environ["VIDEOEDIT_HOME"])/"Exports"/"Instagram-123456789abc"
dest.mkdir(parents=True)
shutil.copyfile({str(img)!r},dest/"Instagram-01.jpg")
shutil.copyfile({str(vid)!r},dest/"Instagram-02.mp4")
with zipfile.ZipFile(dest/"Album.zip","w") as z:
    for n in ("Instagram-01.jpg","Instagram-02.mp4"):z.write(dest/n,n)
print(json.dumps({{"value":{{"folder":dest.name,"files":[{{"file":"Instagram-01.jpg","kind":"image","width":160,"height":120}},{{"file":"Instagram-02.mp4","kind":"video","duration":1000,"size":"160x120"}}],"archive":"Album.zip","failed":0,"cover_only":False}}}}),flush=True)
''')
        return img.read_bytes(),vid.read_bytes()

    def start(self,url="https://instagram.com/p/AlbumCode/?igsh=test"):
        with patch.object(cloud,"BASE",self.root),patch.dict(os.environ,{"MEDIA_ACCESS_KEY":self.key}):
            with self.call("/api/instagram/start",{"url":url}) as r:
                self.assertEqual(r.status,202)
                return json.load(r)["id"]

    def await_job(self,id):
        for _ in range(80):
            with self.call("/api/instagram/status/"+id) as r:state=json.load(r)
            if not state["busy"]:return state
            time.sleep(.05)
        self.fail("fixture job not done")

    def test_auth_origin_validation_and_health(self):
        with self.call("/healthz",key=False) as r:
            self.assertEqual(json.load(r)["service"],"videoeditapp-media")
            self.assertEqual(r.headers["Access-Control-Allow-Origin"],cloud.ORIGIN)
        with self.call("/api/instagram/start",key=False,method="OPTIONS") as r:
            self.assertEqual(r.status,204)
            self.assertIn("Authorization",r.headers["Access-Control-Allow-Headers"])
        self.assert_status(403,"/api/instagram/start",{"url":"https://instagram.com/p/Test"},key=False)
        self.assert_status(403,"/api/instagram/start",{"url":"https://instagram.com/p/Test"},origin="https://evil.example")
        for url in ("https://evil.example/p/Example","https://instagram.com@evil.example/p/Example",
                    "http://instagram.com/p/Example","https://instagram.com/accounts/login/",
                    "https://instagram.com:8080/p/Test","https://127.0.0.1/p/Test"):
            self.assert_status(400,"/api/instagram/start",{"url":url})
        self.assert_status(404,"/api/open",{"key":"project"})
        self.assertEqual(cloud.post_url("https://instagram.com/share/reel/Code123/?igsh=x"),
                         "https://www.instagram.com/share/reel/Code123/")

    def test_real_http_file_download_zip_and_expiry(self):
        img,vid=self.fixture_worker()
        id=self.start()
        state=self.await_job(id)
        self.assertNotIn("error",state);self.assertEqual(len(state["value"]["files"]),2)
        self.assert_status(403,"/api/instagram/status/"+id,key=False)
        for name,typ,expected in [("Instagram-01.jpg","image/jpeg",img),("Instagram-02.mp4","video/mp4",vid)]:
            with self.call("/api/instagram/file/"+id+"/"+name,key=False,origin=None) as r:
                self.assertEqual(r.headers.get_content_type(),typ)
                self.assertIn("attachment",r.headers["Content-Disposition"])
                self.assertEqual(r.read(),expected)
        with self.call("/api/instagram/file/"+id+"/Album.zip",key=False) as r:
            with zipfile.ZipFile(io.BytesIO(r.read())) as z:
                self.assertEqual(z.read("Instagram-01.jpg"),img)
                self.assertEqual(z.read("Instagram-02.mp4"),vid)
        self.assert_status(404,"/api/instagram/file/"+id+"/../cloud_worker.py",key=False)
        self.assert_status(404,"/api/instagram/file/"+"0"*48+"/Instagram-01.jpg",key=False)
        with self.job.lock:self.job.items[id]["finished"]-=10
        self.assert_status(404,"/api/instagram/file/"+id+"/Instagram-01.jpg",key=False)
        self.assertFalse((self.root/"jobs"/id).exists())

    def test_cancel_single_job(self):
        self.fixture_worker(slow=True)
        id=self.start("https://instagram.com/reel/VideoCode/")
        self.assert_status(429,"/api/instagram/start",{"url":"https://instagram.com/p/Other"})
        with self.call("/api/instagram/cancel/"+id,{}) as r:self.assertTrue(json.load(r)["cancelled"])
        state=self.await_job(id)
        self.assertIn("hủy",state["error"])
        self.assertFalse((self.root/"jobs"/id).exists())

if __name__=="__main__":unittest.main()
