// Additive Gaussian density from authorised, deduplicated current-period concession counts.
 // The grid is screen-relative, not a probability or a delivery failure rate.
export function concessionDensity(points,{width=640,height=400,columns=128,rows=80,bandwidth=24}={}){
  if(![width,height,columns,rows,bandwidth].every(Number.isFinite)||width<=0||height<=0||!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||rows<1||columns>256||rows>256||bandwidth<=0||bandwidth>80)throw Error("Invalid density grid");
  const sx=bandwidth*columns/width,sy=bandwidth*rows/height;
  const rx=Math.min(48,Math.max(1,Math.ceil(sx*3))),ry=Math.min(48,Math.max(1,Math.ceil(sy*3)));
  const stride=columns+2*rx,h=rows+2*ry;
  const seeds=new Float64Array(stride*h),horizontal=new Float64Array(stride*h),values=new Float32Array(columns*rows);
  let visibleEvents=0,visibleLocations=0;
  for(const p of points||[]){
    const {x,y,count}=p;
    if(![x,y,count].every(Number.isFinite)||count<=0)continue;
    if(x>=0&&x<=width&&y>=0&&y<=height){visibleEvents+=count;visibleLocations++;}
    const gx=Math.floor(x/width*columns)+rx,gy=Math.floor(y/height*rows)+ry;
    if(gx>=0&&gx<stride&&gy>=0&&gy<h)seeds[gy*stride+gx]+=count;
  }
  const kernel=(r,s)=>Array.from({length:r*2+1},(_,i)=>Math.exp(-.5*((i-r)/s)**2));
  const kx=kernel(rx,sx),ky=kernel(ry,sy);
  for(let y=0;y<h;y++)for(let x=rx;x<rx+columns;x++){
    let v=0;for(let dx=-rx;dx<=rx;dx++)v+=seeds[y*stride+x+dx]*kx[dx+rx];
    horizontal[y*stride+x]=v;
  }
  let peak=0;
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    let v=0;for(let dy=-ry;dy<=ry;dy++)v+=horizontal[(y+ry+dy)*stride+x+rx]*ky[dy+ry];
    values[y*columns+x]=v;if(v>peak)peak=v;
  }
  return {values,columns,rows,peak,scale:Math.max(3,peak),visibleEvents,visibleLocations};
}
export function densityBandwidth(span){return Math.max(16,Math.min(36,120*640/Math.max(1,span)));}
// Fixed absolute count-equivalent colour bands: 1 stays yellow, 2–4 warm,
// 5+ red and 10+ burgundy. Panning must not recolour identical evidence.
export function densityPixels(field){
  const ramp=[[255,247,205],[255,216,90],[248,145,59],[224,49,36],[155,10,24]];
  const pixels=new Uint8ClampedArray(field.values.length*4);
  for(let i=0;i<field.values.length;i++){
    const value=field.values[i];if(value<.035)continue;
    const stops=[0,1,2,5,10];
    let a=stops.findIndex((stop,j)=>j<stops.length-1&&value>=stop&&value<stops[j+1]);
    if(a<0)a=stops.length-1;
    const b=Math.min(ramp.length-1,a+1),mix=a===b?0:(value-stops[a])/(stops[b]-stops[a]);
    for(let c=0;c<3;c++)pixels[4*i+c]=ramp[a][c]*(1-mix)+ramp[b][c]*mix;
    pixels[4*i+3]=Math.min(224,Math.round(146*Math.sqrt(value)));
  }
  return pixels;
}
