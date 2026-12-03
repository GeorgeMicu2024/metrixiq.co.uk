#!/usr/bin/env bash
set -euo pipefail
work="${1:?Temporary working directory required}"
out="${2:?Reference output directory required}"
mkdir -p "$work" "$out"
base='https://api.os.uk/downloads/v1/products/CodePointOpen'
curl --fail --silent --show-error --retry 2 --max-time 60 "$base" -o "$work/product.json"
# API metadata is public; use the reported version, never the current date as a guess.
release=$(python3 - "$work/product.json" <<'PY'
import json, re, sys, datetime
data=json.load(open(sys.argv[1]))
v=str(data.get("version",""))
print("OS reported version: "+v, file=sys.stderr)
for fmt in ("%Y-%m-%d","%Y-%m","%B %Y","%b %Y","%Y%m%d","%Y%m","%d %B %Y","%d/%m/%Y"):
    try:
        d=datetime.datetime.strptime(v,fmt)
        if d.month in (2,5,8,11):
            print(d.strftime("%Y-%m"))
            break
    except ValueError: pass
else:
    m=re.search(r'(20\d{2})[-_/](02|05|08|11)(?:[-_/]\d{2})?(?:$|T|\s)',v)
    if not m: raise SystemExit("Unrecognised release metadata; no import published")
    print(m[1]+"-"+m[2])
PY
)
echo "Official release: $release"
if [[ -n "${CODEPOINT_EXPECTED_RELEASE:-}" && "$release" != "$CODEPOINT_EXPECTED_RELEASE" ]]; then echo "Reference release changed; revalidate before publishing" >&2; exit 1; fi
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --max-time 240 --max-filesize 250000000 "$base/downloads?area=GB&format=CSV&redirect=true" -o "$work/codepoint.zip"
sha256sum "$work/codepoint.zip"
if [[ -n "${CODEPOINT_EXPECTED_SHA256:-}" ]]; then printf "%s  %s\n" "$CODEPOINT_EXPECTED_SHA256" "$work/codepoint.zip" | sha256sum --check --status; fi
python3 - "$work/codepoint.zip" "$work/extracted" <<'PY'
import pathlib,sys,zipfile,shutil
archive,root=sys.argv[1:]
root=pathlib.Path(root)
root.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(archive) as z:
    files=[i for i in z.infolist() if i.filename.lower().startswith("data/csv/") and i.filename.lower().endswith(".csv") and not i.is_dir()]
    if len(files)<100 or sum(i.file_size for i in files)>500_000_000: raise SystemExit("Unexpected national CSV coverage")
    for i in files:
        name=pathlib.PurePosixPath(i.filename).name
        if not name.isascii() or not name[:-4].isalpha() or len(name[:-4])>2: raise SystemExit("Unexpected CSV name")
        with z.open(i) as src, (root/name).open("wb") as dst: shutil.copyfileobj(src,dst)
    for i in z.infolist():
        if pathlib.PurePosixPath(i.filename).name.lower()=="licence.txt" and i.file_size<1_000_000:
            (root/"licence.txt").write_bytes(z.read(i))
            break
    else: raise SystemExit("Official licence missing")
PY
node scripts/build-codepoint-reference.mjs "$work/extracted" "$out" "$release"
cp "$work/extracted/licence.txt" "$out/licence.txt"
python3 - "$out" <<'PY'
import json,pathlib,hashlib,sys
root=pathlib.Path(sys.argv[1]); m=json.loads((root/"manifest.json").read_text())
assert m["accepted"]>=1_400_000, "Incomplete postcode coverage"
assert len(m["shards"])>=2000, "Incomplete district coverage"
assert all(d in m["shards"] for d in ["LS12","YO21","SW1A"]), "Missing reference district"
for district,meta in m["shards"].items():
    raw=(root/(district+".json")).read_bytes()
    assert hashlib.sha256(raw).hexdigest()==meta["sha256"],"Shard integrity failure"
print("PASS official reference import, licence, coverage and shard integrity:",m["release"],m["accepted"],len(m["shards"]))
PY
