import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { postcodeUnit, postcodeDistrict } from "../lib/analytics/deliveryHeatmap.js";
import { referencePoint } from "../lib/analytics/postcodeReference.js";

export function parseCodePointLine(line){
  // Official CSV starts with quoted postcode, positional quality, easting, northing.
  const match=line.match(/^"([A-Z0-9 ]+)",(\d+),(\d+),(\d+),/i);
  if(!match)return null;
  const unit=postcodeUnit(match[1]),point=referencePoint([Number(match[3]),Number(match[4]),Number(match[2])]);
  return unit&&point?{unit,district:postcodeDistrict(unit),value:[point.e,point.n,point.q]}:null;
}
export async function buildReference({input,output,release}){
  if(!/^\d{4}-(02|05|08|11)$/.test(release))throw new Error("Specify official release YYYY-MM (Feb/May/Aug/Nov).");
  const files=(await readdir(input)).filter(f=>/^[a-z]{1,2}\.csv$/i.test(f)).sort();
  if(!files.length)throw new Error("No official postcode-area CSV files found.");
  const shards=new Map(),conflicts=new Set();let rejected=0,rows=0;
  for(const file of files){
    for(const line of (await readFile(path.join(input,file),"utf8")).split(/\r?\n/)){
      if(!line.trim())continue;rows++;
      const item=parseCodePointLine(line);
      if(!item){rejected++;continue;}
      if(!shards.has(item.district))shards.set(item.district,new Map());
      const shard=shards.get(item.district),previous=shard.get(item.unit);
      if(conflicts.has(item.unit))continue;
      if(previous&&JSON.stringify(previous)!==JSON.stringify(item.value)){
        conflicts.add(item.unit);shard.delete(item.unit);continue;
      }
      shard.set(item.unit,item.value);
    }
  }
  await mkdir(output,{recursive:true});let accepted=0;
  const manifest={source:"OS Code-Point Open",release,crs:"EPSG:27700",quality:[10,20,30],rows,rejected,conflicts:conflicts.size,shards:{}};
  for(const [district,points] of [...shards].sort(([a],[b])=>a.localeCompare(b))){
    if(!points.size)continue;
    const json=JSON.stringify({district,release,crs:manifest.crs,points:Object.fromEntries([...points].sort(([a],[b])=>a.localeCompare(b)))});
    await writeFile(path.join(output,district+".json"),json);
    accepted+=points.size;
    manifest.shards[district]={count:points.size,bytes:Buffer.byteLength(json),sha256:createHash("sha256").update(json).digest("hex")};
  }
  manifest.accepted=accepted;
  if(!accepted)throw new Error("No valid reference points.");
  await writeFile(path.join(output,"manifest.json"),JSON.stringify(manifest,null,2));
  console.log(JSON.stringify({rows,accepted,rejected,conflicts:conflicts.size,districts:Object.keys(manifest.shards).length}));
  return manifest;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname)){
  const [input,output,release]=process.argv.slice(2);
  if(!input||!output||!release)throw new Error("Usage: node scripts/build-codepoint-reference.mjs <extracted Data/CSV> <output> <YYYY-MM>");
  await buildReference({input,output,release});
}
