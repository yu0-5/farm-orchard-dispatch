import { readdir, readFile, writeFile } from 'node:fs/promises';

const assetTypes={'.webp':'image/webp','.ttf':'font/ttf'};
const readText = path => readFile(new URL(path,import.meta.url),'utf8');
const dataURL = (buffer,mime) => 'data:' + mime + ';base64,' + Buffer.from(buffer).toString('base64');
const files = await readdir(new URL('./assets/',import.meta.url));
const assets = {};
for (const name of files) {
  const mime=assetTypes[name.slice(name.lastIndexOf('.'))];
  if (mime) assets[name]=dataURL(await readFile(new URL('./assets/'+name,import.meta.url)),mime);
}
const imports={};
for (const name of await readdir(new URL('./src/',import.meta.url))) {
  if (!name.endsWith('.mjs')) continue;
  const source=(await readText('./src/'+name)).replace(/from '\.\/([\w-]+\.mjs)'/g,"from 'orchard/$1'");
  imports['orchard/'+name]=dataURL(source,'text/javascript');
}
const relative = /\.\/assets\/([\w.-]+)/g;
const inline = text=>text.replace(relative,(url,name)=>assets[name]??url);
const css = inline(await readText('./style.css'));
const runtimeAssets = Object.fromEntries(Object.entries(assets).filter(([name])=>/^(fruit-|truck-)/.test(name)));
const html=inline(await readText('./index.html'))
  .replace('<link rel="stylesheet" href="./style.css">','<style>'+css+'</style>')
  .replace('<script type="module" src="./src/main.mjs"></script>',
    '<script>globalThis.orchardAssets='+JSON.stringify(runtimeAssets)+'</script>\n'+
    '<script type="importmap">'+JSON.stringify({imports})+'</script>\n'+
    '<script type="module">import "orchard/main.mjs";</script>');
await writeFile(new URL('./试玩.html',import.meta.url),html);
console.log('生成试玩.html');
