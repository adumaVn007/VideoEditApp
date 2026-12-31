"""Isolated, bounded Instagram worker for the cloud (not desktop editor)."""
import json
import sys
from pathlib import Path

def main():
    from social import download_instagram
    try:
        url=json.load(sys.stdin)["url"]
        result=download_instagram(url,Path.cwd(),max_total=160*1024**2,
                                  max_video=128*1024**2,max_variants=4)
        print(json.dumps({"value":result},ensure_ascii=False),flush=True)
    except ValueError as exc:
        print(json.dumps({"error":str(exc)[:500]},ensure_ascii=False),flush=True)
    except Exception:
        print(json.dumps({"error":"Không tải được nội dung công khai. Kiểm tra link hoặc thử lại sau."}),flush=True)

if __name__=="__main__":
    main()
