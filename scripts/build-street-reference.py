"""Build small, public 10km BNG road tiles from OS Open Roads shapefiles.
No operational postcode, shipment or customer information is accepted.
"""
import argparse, json, math, pathlib, zipfile, tempfile
import shapefile
from shapely.geometry import LineString, box

def build(archive, output, release, tiles):
    output=pathlib.Path(output); output.mkdir(parents=True,exist_ok=True)
    cells={tile:[] for tile in tiles}
    bounds={tile:box(tile[0]*10000,tile[1]*10000,(tile[0]+1)*10000,(tile[1]+1)*10000) for tile in tiles}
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
                        possible=[t for t in tiles if x0<=(t[0]+1)*10000 and x1>=t[0]*10000 and y0<=(t[1]+1)*10000 and y1>=t[1]*10000]
                        if not possible: continue
                        record={k.lower():v for k,v in sr.record.as_dict().items()}
                        label=str(record.get("name1") or record.get("roadnumber") or "")[:150].strip()
                        kind=str(record.get("class") or "")[:40]
                        indices=list(shape.parts)+[len(shape.points)]
                        for a,b in zip(indices,indices[1:]):
                            if b-a<2: continue
                            geom=LineString(shape.points[a:b])
                            for tile in possible:
                                clipped=geom.intersection(bounds[tile])
                                lines=[clipped] if clipped.geom_type=="LineString" else list(clipped.geoms) if hasattr(clipped,"geoms") else []
                                for line in lines:
                                    if line.geom_type!="LineString" or line.is_empty: continue
                                    coords=[[round(x),round(y)] for x,y,*_ in line.simplify(2,preserve_topology=True).coords]
                                    if len(coords)>=2: cells[tile].append([label,kind,coords])
    manifest={"source":"OS Open Roads","release":release,"crs":"EPSG:27700","tileSize":10000,"tiles":{}}
    for (e,n),roads in cells.items():
        key=f"{e}-{n}"
        payload={"tile":key,"release":release,"crs":"EPSG:27700","roads":roads}
        raw=json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode()
        (output/(key+".json")).write_bytes(raw)
        manifest["tiles"][key]={"roads":len(roads),"named":sum(bool(r[0]) for r in roads),"bytes":len(raw)}
    (output/"manifest.json").write_text(json.dumps(manifest,indent=2))
    print(json.dumps(manifest))
    if not all(v["roads"]>0 and v["named"]>0 for v in manifest["tiles"].values()): raise ValueError("Expected named public road geometry missing")
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("archive");parser.add_argument("output");parser.add_argument("release");parser.add_argument("tiles",nargs="+")
    args=parser.parse_args()
    tiles={tuple(map(int,t.split("-"))) for t in args.tiles}
    if not all(0<=e<70 and 0<=n<130 for e,n in tiles): raise ValueError("Invalid British National Grid tile")
    build(args.archive,args.output,args.release,tiles)
