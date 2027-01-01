const fs=require('fs'),JS=process.argv[2],S=require(JS+'/stomps.js'),NC=require(JS+'/nowcast.js'),W=1536,C=4;
(async()=>{const go=await S.engine(async f=>{const b=fs.readFileSync(JS+'/'+f);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)});let ms=[];
for(const j of JSON.parse(fs.readFileSync('/tmp/rvj/jobs.json'))){const b=fs.readFileSync(`/tmp/rvj/${j.name}.bin`),pic=i=>new Uint8Array(b.buffer,b.byteOffset+i*W*W,W*W);
const shrink=p=>{const n=W/C,o=new Uint8Array(n*n);for(let i=0;i<p.length;i++)if(p[i]>=24){const k=((i/W/C)|0)*n+(((i%W)/C)|0);if(p[i]>o[k])o[k]=p[i]}return o};
const m=NC.motion([4,3,2,1,0].map(k=>shrink(pic(j.s-k))),W/C,{maxSpeed:+(process.env.MS||9)});const st=m||NC.revive({u:Array(25).fill(0),v:Array(25).fill(0),all:null,n:W/C});
let t=performance.now();const SEASON=j.la>0?182*86400:0,out=go({lat:j.la,lon:j.lo,time:j.times[j.s]+Math.round((j.lo-151.2)/15*3600)+SEASON,pics:[0,1,3,5].map(k=>pic(j.s-k)),x0:j.org[0]*512,y0:j.org[1]*512,w:W,motion:{u:st.u,v:st.v,n:st.n},mx:j.org[0]*512/C,my:j.org[1]*512/C,coarse:C},S.moving());ms.push(performance.now()-t);
fs.writeFileSync(`/tmp/rvj/${j.name}_${j.s}.out`,Buffer.concat(out.map(a=>Buffer.from(a.buffer))));fs.writeFileSync(`/tmp/rvj/${j.name}_${j.s}.json`,JSON.stringify(m&&m.all))}
console.log(ms.length,'runs, ms each',Math.round(ms.sort((a,b)=>a-b)[ms.length>>1]))})()
