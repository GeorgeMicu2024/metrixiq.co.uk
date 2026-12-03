// Public OS Open Roads tiles, same-origin only. Never include postcode or shipment identifiers in requests.
export function streetTileKeys(e,n,span,aspect=640/400){
  if(![e,n,span,aspect].every(Number.isFinite)||span<=0||span>20000||aspect<=0)return [];
  const half=span/2,vertical=half/aspect,keys=[];
  for(let x=Math.max(0,Math.floor((e-half)/10000));x<=Math.min(69,Math.floor((e+half)/10000));x++){
    for(let y=Math.max(0,Math.floor((n-vertical)/10000));y<=Math.min(129,Math.floor((n+vertical)/10000));y++)keys.push(x+"-"+y);
  }
  return keys.length<=12?keys:[];
}
export function validateStreetTile(data,key){
  if(!/^(?:[0-9]|[1-6][0-9])-(?:[0-9]|[1-9][0-9]|1[0-2][0-9])$/.test(key)||data?.tile!==key||data?.crs!=="EPSG:27700"||!Array.isArray(data.roads))throw new Error("Invalid street reference");
  const [x,y]=key.split("-").map(Number);
  return data.roads.filter(r=>Array.isArray(r)&&typeof r[0]==="string"&&r[0].length<=150&&typeof r[1]==="string"&&r[1].length<=40&&Array.isArray(r[2])&&r[2].length>=2&&r[2].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=x*10000&&p[0]<=(x+1)*10000&&p[1]>=y*10000&&p[1]<=(y+1)*10000));
}
export async function loadStreetTiles(keys,{fetcher=fetch,signal}={}){
  const roads=[],missing=[];
  for(let i=0;i<keys.length;i+=4){
    await Promise.all(keys.slice(i,i+4).map(async key=>{
      try{
        if(!/^(?:[0-9]|[1-6][0-9])-(?:[0-9]|[1-9][0-9]|1[0-2][0-9])$/.test(key))throw new Error("Invalid tile key");
        const response=await fetcher("/geo/streets/"+key+".json.gz",{signal,credentials:"same-origin",redirect:"error",referrerPolicy:"no-referrer"});
        if(!response.ok)throw new Error("Street tile unavailable");
        const buffer=await response.arrayBuffer();
        if(buffer.byteLength>12_000_000)throw new Error("Street tile too large");
        const bytes=new Uint8Array(buffer);
        const stream=bytes[0]===31&&bytes[1]===139?new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip")):new Blob([buffer]).stream();
        const reader=stream.getReader(),chunks=[];let size=0;
        while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>12_000_000){await reader.cancel();throw new Error("Street tile exceeds decoded budget");}chunks.push(value);}
        const data=JSON.parse(await new Blob(chunks).text());
        roads.push(...validateStreetTile(data,key));
      }catch(error){if(signal?.aborted)throw error;missing.push(key);}
    }));
  }
  return {roads,missing:missing.sort()};
}
