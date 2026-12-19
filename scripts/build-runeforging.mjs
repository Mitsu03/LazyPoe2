import fs from 'node:fs/promises';
const get=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(`${r.status} ${url}`);return r;};
const version=(await(await get('https://repoe-fork.github.io/poe2/version.txt')).text()).trim();
const bases=Object.values(await(await get('https://repoe-fork.github.io/poe2/base_items.min.json')).json());
const byName=new Map(bases.map(b=>[b.name,b]));
const html=await(await get('https://poe2db.tw/us/Verisium')).text();
const recipes=[];let unsupported=0;
for(const m of html.matchAll(/Runeforging: <a[^>]*>([^<]+)<\/a>, (.*?)<\/div>/gs)){
 const input=m[1],output=`Runeforged ${input}`,base=byName.get(output);
 const materials=[...m[2].matchAll(/href="([^"]+)"[^>]*>.*?<\/a> <span class="itemQuantity">([\d,]+)<\/span>/gs)].map(x=>({name:decodeURIComponent(x[1]).replaceAll('_',' '),count:Number(x[2].replaceAll(',',''))}));
 if(!base||!materials.length||materials.some(x=>!Number.isSafeInteger(x.count)||x.count<=0)){unsupported++;continue;}
 recipes.push({input,output,itemClass:base.item_class,properties:base.properties,materials});
}
if(recipes.length<400)throw Error(`Only ${recipes.length} verified base transformations; review layout`);
await fs.writeFile('src/data/runeforging.json',JSON.stringify({version,source:'https://poe2db.tw/us/Verisium',recipes,unsupported}));
console.log(JSON.stringify({version,recipes:recipes.length,unsupported}));
