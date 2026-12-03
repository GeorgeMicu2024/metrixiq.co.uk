"""Build small, public 10km BNG road tiles from OS Open Roads shapefiles.
No operational postcode, shipment or customer information is accepted.
"""
import argparse, json, math, pathlib, zipfile, tempfile, gzip, hashlib
import shapefile
from shapely.geometry import LineString, box

def build(archive, output, release, tiles):
    output=pathlib.Path(output); output.mkdir(parents=True,exist_ok=True)
    cells={}; bounds={}
    national=tiles is None
    with zipfile.ZipFile(archive) as z:
        names=z.namelist()
        candidates=[n for n in names if n.lower().endswith(".shp") and "roadlink" in n.lower()]
        if not candidates: raise ValueError("Missing official RoadLink geometry")
        for name in candidates:
            stem=name[:-4]
            # Open the matched Shapefile components directly. No arbitrary archive extraction.
            with z.open(name) as shp,z.open(stem+".shx") as shx,z.open(stem+".dbf") as dbf:
                with shapefile.Reader(shp=shp,shx=shx,dbf=dbf,encoding="utf-8",encodingErrors="replace") as reader:
                    fields={f[0].lower() for f in reader.fields[1:]}
                    if "name1" not in fields or "class" not in fields: raise ValueError("Unexpected RoadLink schema: "+str(fields))
                    for sr in reader.iterShapeRecords():
                        shape=sr.shape
                        if len(shape.points)<2: continue
                        x0,y0,x1,y1=shape.bbox
                        possible=[(e,n) for e in range(max(0,math.floor(x0/10000)),min(69,math.floor(x1/10000))+1) for n in range(max(0,math.floor(y0/10000)),min(129,math.floor(y1/10000))+1) if national or (e,n) in tiles]
                        if not possible: continue
                        record={k.lower():v for k,v in sr.record.as_dict().items()}
                        label=str(record.get("name1") or record.get("roadnumber") or "")[:150].strip()
                        kind=str(record.get("class") or "")[:40]
                        indices=list(shape.parts)+[len(shape.points)]
                        for a,b in zip(indices,indices[1:]):
                            if b-a<2: continue
                            geom=LineString(shape.points[a:b])
                            for tile in possible:
                                if tile not in bounds: bounds[tile]=box(tile[0]*10000,tile[1]*10000,(tile[0]+1)*10000,(tile[1]+1)*10000)
                                clipped=geom.intersection(bounds[tile])
                                lines=[clipped] if clipped.geom_type=="LineString" else list(clipped.geoms) if hasattr(clipped,"geoms") else []
                                for line in lines:
                                    if line.geom_type!="LineString" or line.is_empty: continue
                                    coords=[[round(x),round(y)] for x,y,*_ in line.simplify(2,preserve_topology=True).coords]
                                    if len(coords)>=2: cells.setdefault(tile,[]).append([label,kind,coords])
    manifest={"source":"OS Open Roads","release":release,"crs":"EPSG:27700","tileSize":10000,"tiles":{}}
    for (e,n),roads in cells.items():
        key=f"{e}-{n}"
        payload={"tile":key,"release":release,"crs":"EPSG:27700","roads":roads}
        raw=json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode()
        compressed=gzip.compress(raw,compresslevel=6,mtime=0)
        (output/(key+".json.gz")).write_bytes(compressed)
        manifest["tiles"][key]={"roads":len(roads),"named":sum(bool(r[0]) for r in roads),"bytes":len(raw),"storedBytes":len(compressed),"sha256":hashlib.sha256(compressed).hexdigest()}
    (output/"manifest.json").write_text(json.dumps(manifest,indent=2))
    summary={"release":release,"tiles":len(cells),"roads":sum(v["roads"] for v in manifest["tiles"].values()),"named":sum(v["named"] for v in manifest["tiles"].values()),"storedBytes":sum(v["storedBytes"] for v in manifest["tiles"].values()),"maxTileBytes":max((v["storedBytes"] for v in manifest["tiles"].values()),default=0)}
    print(json.dumps(summary))
    if not cells or summary["named"]==0: raise ValueError("Expected named public road geometry missing")
    if not national and not tiles.issubset(cells): raise ValueError("Missing pilot cells")
    if national and (summary["tiles"]<1500 or summary["roads"]<1000000): raise ValueError("Incomplete national coverage")
    if summary["storedBytes"]>250_000_000 or summary["maxTileBytes"]>2_000_000: raise ValueError("Geographic storage budget exceeded; do not publish")
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("archive");parser.add_argument("output");parser.add_argument("release");parser.add_argument("tiles",nargs="+")
    args=parser.parse_args()
    tiles=None if args.tiles==["all"] else {tuple(map(int,t.split("-"))) for t in args.tiles}
    if tiles is not None and not all(0<=e<70 and 0<=n<130 for e,n in tiles): raise ValueError("Invalid British National Grid tile")
    build(args.archive,args.output,args.release,tiles)
