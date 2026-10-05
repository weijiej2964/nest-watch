const fs = require('node:fs');
const ts = require('typescript');
const Module = require('node:module');
function loadRoute(file) {
 const mod = new Module(file);
 mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file+'.cjs');
 return mod.exports.GET;
}
const places = loadRoute('app/api/building-photos/route.ts');
const street = loadRoute('app/api/building-streetview/route.ts');
async function main() {
 const url=new URL('https://data.cityofnewyork.us/resource/hex3-52q6.json');
 url.search=new URLSearchParams({'$select':'bin,boro,house_number,street,issue_date,violation_number,description', '$where':"boro='1' AND house_number IS NOT NULL AND street IS NOT NULL AND issue_date between '20260101' and '20261231'", '$order':'issue_date DESC', '$limit':'100'});
 const response=await fetch(url);
 if(!response.ok) throw new Error('NYC HTTP '+response.status);
 const rows=await response.json();
 const results=JSON.parse(fs.readFileSync('.tmp/showcase-results.json','utf8')).filter(x=>/^2026/.test(x.issue_date)); const seen=new Set(results.map(x=>x.bin));
 for(const row of rows) {
   if(seen.has(row.bin)) continue;
   seen.add(row.bin);
   const address=`${row.house_number.trim()} ${row.street.trim().replace(/\s+/g,' ')}, Manhattan, NY`;
   const req=new Request('http://localhost/api/building-photos?'+new URLSearchParams({address}));
   const photosResponse=await places(req); const data=await photosResponse.json();
   let image='none';
   if(data.photos?.length) {const r=await places(new Request('http://localhost'+data.photos[0].src)); if(r.ok) image='Places photo';}
   if(image==='none') {const r=await street(req); if(r.ok) image='Street View';}
   const result={...row,address,image,placesStatus:photosResponse.status};
   console.log(JSON.stringify(result));results.push(result);
   if(results.filter(x=>x.image!=='none').length>=10 || results.length>=15) break;
 }
 fs.writeFileSync('.tmp/showcase-results.json',JSON.stringify(results,null,2));
}
main().catch(e=>{console.error('Verification failed:',e.message);process.exitCode=1;});
