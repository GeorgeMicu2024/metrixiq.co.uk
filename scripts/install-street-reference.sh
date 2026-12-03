#!/usr/bin/env bash
set -euo pipefail
# Public geography only. No user records, operational identifiers or credentials.
out="${1:?Output directory required}"
cache="${2:?Cache directory required}"
release=2026-10
expected_size=585789648
mkdir -p "$cache" "$(dirname "$out")"
verify() {
python3 - "$1" "$release" <<'PY'
import hashlib,json,pathlib,re,sys
root=pathlib.Path(sys.argv[1])
m=json.loads((root/"manifest.json").read_text())
assert m["release"]==sys.argv[2] and m["source"]=="OS Open Roads" and m["crs"]=="EPSG:27700" and m["tileSize"]==10000
tiles=m["tiles"]
assert len(tiles)==2739
assert sum(v["roads"] for v in tiles.values())==4067118
assert sum(v["named"] for v in tiles.values())==2777266
assert sum(v["storedBytes"] for v in tiles.values())<=250_000_000
assert (root/"licence.txt").stat().st_size>0
for key,v in tiles.items():
    assert re.fullmatch(r"(?:[0-9]|[1-6][0-9])-(?:[0-9]|[1-9][0-9]|1[0-2][0-9])",key)
    p=root/(key+".json.gz")
    assert 0<p.stat().st_size==v["storedBytes"]<=2_000_000
    assert hashlib.sha256(p.read_bytes()).hexdigest()==v["sha256"]
print("PASS national street release, coverage, storage budget and checksums",len(tiles))
PY
}
reference="$cache/$release"
if ! verify "$reference" 2>/dev/null; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  base=https://api.os.uk/downloads/v1/products/OpenRoads
  curl -fsS --retry 2 --max-time 60 "$base" -o "$work/product.json"
  curl -fsS --retry 2 --max-time 60 "$base/downloads" -o "$work/downloads.json"
  python3 - "$work" "$release" "$expected_size" <<'PY'
import json,pathlib,re,sys,urllib.parse
p=pathlib.Path(sys.argv[1])
product=json.loads((p/"product.json").read_text())
assert str(product["version"])==sys.argv[2], "New road release requires independent validation"
data=json.loads((p/"downloads.json").read_text())
item=next(x for x in data if "Shapefile" in x.get("format","") and x.get("area")=="GB")
assert item["size"]==int(sys.argv[3]), "Unexpected official archive size"
url=urllib.parse.urlparse(item["url"])
assert url.scheme=="https" and url.hostname=="api.os.uk" and not url.username and not url.password
assert re.fullmatch(r"[0-9a-fA-F]{32}",item["md5"])
(p/"url").write_text(item["url"])
(p/"md5").write_text(item["md5"])
PY
  curl -fsSL --proto '=https' --proto-redir '=https' --retry 2 --max-time 480 --max-filesize "$expected_size" "$(cat "$work/url")" -o "$work/roads.zip"
  printf '%s  %s\n' "$(cat "$work/md5")" "$work/roads.zip" | md5sum --check
  python3 -m venv "$work/venv"
  "$work/venv/bin/python" -m pip install --disable-pip-version-check --no-input pyshp==2.3.1 shapely==2.1.2
  "$work/venv/bin/python" scripts/build-street-reference.py "$work/roads.zip" "$work/generated" "$release" all
  python3 - "$work/roads.zip" "$work/generated" <<'PY'
import pathlib,zipfile,sys
with zipfile.ZipFile(sys.argv[1]) as z:
    names=[n for n in z.namelist() if pathlib.PurePosixPath(n).name.lower()=="licence.txt"]
    if not names: raise SystemExit("Missing official licence")
    pathlib.Path(sys.argv[2],"licence.txt").write_bytes(z.read(names[0]))
PY
  verify "$work/generated"
  rm -rf "$reference"
  mv "$work/generated" "$reference"
fi
mkdir -p "$out"
cp -a "$reference/." "$out/"
verify "$out"
