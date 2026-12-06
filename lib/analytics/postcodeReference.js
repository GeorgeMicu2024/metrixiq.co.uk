import { postcodeLocation, postcodeSector, postcodeDistrict } from "./deliveryHeatmap.js";
// Public Code-Point Open reference only. No shipment or full postcode leaves the browser.
// Shards are indexed by outward district; coordinates are British National Grid metres.
export function referencePoint(value){
  if(!Array.isArray(value)||value.length!==3)return null;
  const [e,n,q]=value;
  if(!Number.isInteger(e)||!Number.isInteger(n)||e<=0||e>700000||n<=0||n>1300000||![10,20,30].includes(q))return null;
  return {e,n,q};
}
export async function loadPostcodeReferences(postcodes,{fetcher=fetch,signal}={}){
  const units=[...new Set(postcodes.map(postcodeLocation).filter(Boolean))];
  const groups=new Map();
  for(const unit of units){const d=postcodeDistrict(unit);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(unit);}
  const references={},missingDistricts=[];
  // Sequential batches avoid launching hundreds of requests on mobile.
  const entries=[...groups.entries()];
  for(let i=0;i<entries.length;i+=4){
    await Promise.all(entries.slice(i,i+4).map(async([district,requested])=>{
      try{
        const response=await fetcher("/geo/codepoint/"+district+".json",{signal,credentials:"same-origin",redirect:"error",referrerPolicy:"no-referrer"});
        if(!response.ok)throw new Error("Reference unavailable");
        const data=await response.json();
        if(data?.district!==district||data?.crs!=="EPSG:27700"||!/^\d{4}-\d{2}$/.test(data?.release??"")||!data.points||typeof data.points!=="object")throw new Error("Invalid reference");
        for(const unit of requested){
          if(postcodeSector(unit)){
            // Arithmetic mean of valid public postcode reference points in
            // the sector. This is an approximate area centre, not an address.
            let e=0,n=0,count=0;
            for(const [code,value] of Object.entries(data.points)){
              if(code.slice(0,-2)!==unit)continue;
              const p=referencePoint(value);if(!p)continue;
              e+=p.e;n+=p.n;count++;
            }
            if(count)references[unit]={e:Math.round(e/count),n:Math.round(n/count),q:30,precision:"sector",release:data.release};
            continue;
          }
          if(!Object.hasOwn(data.points,unit))continue;
          const p=referencePoint(data.points[unit]);
          if(p)references[unit]={...p,release:data.release};
        }
      }catch(error){if(signal?.aborted)throw error;missingDistricts.push(district);}
    }));
  }
  return {references,missingDistricts:missingDistricts.sort()};
}
