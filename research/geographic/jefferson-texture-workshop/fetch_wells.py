"""Fetch six licensed historic Jefferson facade references; never modify game assets."""
import argparse, hashlib, io, json, re, sys, urllib.parse, urllib.request
from pathlib import Path
from PIL import Image

SOURCES=[
 ("stearns","detroit-89989","Frederick_Stearns_Building_Detroit_MI.jpg","2008-10-04",2340,1287,617022,"56b22665af95f741a3f85ef2133cd982433bdef8","2008-10-04T15:18"),
 ("garden-court","868842406","Garden_Court_Apartments_Detroit_MI.jpg","2008-09-27",1500,1764,1783214,"9d0c5803e5d9403e238f211c9c4c53c8a1d838f6","2008-09-27T16:02"),
 ("bagley","114282642","Bagley_House_Detroit_MI.jpg","2008-09-27",1434,1314,1218277,"4b731272164854505796a82fb3429ac65a822b45","2008-09-27T16:13"),
 ("wells","955779335","Wells_House_Detroit_MI.jpg","2008-09-27",1536,1380,None,None,"2008-09-27T16:17"),
 ("pasadena","957898908","Pasadena_Apartments_Detroit_MI.jpg","2008-09-27",1536,1956,2025836,"7b7b4de2a8e492b326e4d07b6ba2fda2b89f5446","2008-09-27T15:54"),
 ("palms","jefferson-city-8423552-0","The_Palms_Apartments_Detroit_MI.jpg","2008-09-27",1800,1832,2035149,"300cf07c6162ef3a44a52915c8bc0edf577394a9","2008-09-27"),
]
LICENSE="https://creativecommons.org/licenses/by-sa/3.0/"
LIMIT=12_000_000
def get(url,agent):
    req=urllib.request.Request(url,headers={"User-Agent":agent,"Accept-Encoding":"identity"})
    with urllib.request.urlopen(req,timeout=25) as r:
        if urllib.parse.urlsplit(r.geturl()).hostname not in {"commons.wikimedia.org","upload.wikimedia.org"}:
            raise ValueError("Unexpected redirect")
        data=r.read(LIMIT+1)
        if len(data)>LIMIT: raise ValueError("File too large")
        return data
def sha1_hex(value):
    if re.fullmatch(r"[0-9a-f]{40}",value): return value
    if re.fullmatch(r"[0-9a-z]{1,31}",value): return f"{int(value,36):040x}"
    raise ValueError("Unexpected source SHA1")
def source_info(row,agent):
    key,gid,file,date,w,h,size,pinned,stamp=row
    md=hashlib.md5(file.encode()).hexdigest()
    url=f"https://upload.wikimedia.org/wikipedia/commons/{md[0]}/{md[:2]}/{file}"
    page="https://commons.wikimedia.org/wiki/File:"+file
    if pinned:
        return url,page,size,pinned,"pinned Commons file-page SHA-1"
    q=urllib.parse.urlencode({"action":"query","titles":"File:"+file,"prop":"imageinfo","iiprop":"url|size|sha1|timestamp|user|mime","format":"json","formatversion":2})
    info=json.loads(get("https://commons.wikimedia.org/w/api.php?"+q,agent))["query"]["pages"][0]["imageinfo"][0]
    # Compare the exact source path after decoding only URL escaping; retain original host, creator, upload time, format and pixel dimensions.
    actual=urllib.parse.urlsplit(info["url"]); canonical=urllib.parse.urlsplit(url)
    checks={"url": actual.scheme=="https" and actual.netloc==canonical.netloc and urllib.parse.unquote(actual.path)==canonical.path,
            "timestamp":info["timestamp"].startswith(stamp),
            "user":info["user"].replace("_"," ")=="Andrew Jameson",
            "width":info["width"]==w,"height":info["height"]==h,"mime":info["mime"]=="image/jpeg"}
    print("Wells API metadata:",json.dumps(info,sort_keys=True),flush=True)
    print("Wells identity checks:",json.dumps(checks,sort_keys=True),flush=True)
    if not all(checks.values()):
        raise ValueError("Wells source revision differs from reviewed file page")
    return url,page,info["size"],sha1_hex(info["sha1"]),"live Commons imageinfo SHA-1 and reviewed 2008 upload identity"
def check_image(data,expected,size,w,h):
    if len(data)!=size or hashlib.sha1(data).hexdigest()!=expected:
        raise ValueError("Original file byte count or SHA-1 mismatch")
    with Image.open(io.BytesIO(data)) as im:
        if im.format!="JPEG" or im.size!=(w,h): raise ValueError("Image format/dimensions mismatch")
        im.verify()
    with Image.open(io.BytesIO(data)) as im: im.load()
    return hashlib.sha256(data).hexdigest()
def write_json(path,obj):
    path.write_text(json.dumps(obj,indent=2)+"\n",encoding="utf-8")
def run(out,agent,local):
    out.mkdir(parents=True,exist_ok=False)
    records=[]
    for row in [r for r in SOURCES if r[0]=="wells"]:
        key,gid,file,date,w,h,_,_,_=row
        record={"key":key,"buildingId":gid,"filename":file,"runtimeApproved":False}
        try:
            url,page,size,expected,method=source_info(row,agent)
            data=(local/file).read_bytes() if local else get(url,agent)
            digest=check_image(data,expected,size,w,h)
            d=out/key; d.mkdir()
            (d/file).write_bytes(data)
            receipt={"creator":"Andrew Jameson","source":page,"originalFileUrl":url,"captureDate":date,"license":"CC-BY-SA-3.0","licenseUrl":LICENSE,"derivativeUseConfirmed":True,"rightsEvidence":page+" ; CC BY-SA 3.0 license section reviewed","sourceSha256":digest,"publishedSha1":expected,"identityVerification":method,"changes":"None; original bytes","status":"historical reference only","runtimeApproved":False}
            write_json(d/"receipt.json",receipt)
            record.update(status="verified",sha256=digest,receipt=f"{key}/receipt.json",path=f"{key}/{file}")
        except Exception as e:
            record.update(status="failed",error=f"{type(e).__name__}: {e}")
        records.append(record); print(key,record["status"],record.get("error",""),flush=True)
    write_json(out/"manifest.json",{"status":"reference-only","scope":"Wells-only supplement; previous five originals are retained separately","complete":all(r["status"]=="verified" for r in records),"sources":records,"currentConditionVerified":False,"nativePerformanceVerified":False})
    (out/"ATTRIBUTION.txt").write_text("Andrew Jameson — original 2008 photographs, CC BY-SA 3.0: "+LICENSE+"\nNo modifications to downloaded originals. Any adaptations must retain attribution, link, changes notice and applicable share-alike license. No game runtime approval.\n"+"\n".join("https://commons.wikimedia.org/wiki/File:"+r["filename"] for r in records)+"\n",encoding="utf-8")
    return 0 if all(r["status"]=="verified" for r in records) else 1
def self_test():
    f=io.BytesIO(); Image.new("RGB",(13,17),(31,52,71)).save(f,format="JPEG"); b=f.getvalue(); h=hashlib.sha1(b).hexdigest()
    assert check_image(b,h,len(b),13,17)==hashlib.sha256(b).hexdigest()
    for args in [(b,"0"*40,len(b),13,17),(b,h,len(b)+1,13,17),(b,h,len(b),14,17)]:
        try: check_image(*args)
        except ValueError: pass
        else: raise AssertionError("Invalid image accepted")
    assert sha1_hex("1")==("0"*39+"1") and sha1_hex(h)==h
    for r in SOURCES:
        if r[7]: assert len(r[7])==40 and r[6]>0
    print("PASS synthetic JPEG integrity, wrong hash/size/dimensions rejection, hash conversion")
if __name__=="__main__":
    p=argparse.ArgumentParser(); p.add_argument("--out",type=Path); p.add_argument("--local",type=Path,help="folder with exact original Commons filenames; Wells still needs imageinfo"); p.add_argument("--user-agent",default="DigitalStatic-JeffersonReferenceWorkshop/0.2 (https://github.com/robjasper2084/Jungle-Lotto)"); p.add_argument("--self-test",action="store_true"); a=p.parse_args()
    if a.self_test: self_test()
    elif not a.out: p.error("--out is required")
    else: sys.exit(run(a.out,a.user_agent,a.local))
