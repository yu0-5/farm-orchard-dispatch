import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep, extname } from 'node:path';

const root=resolve(fileURLToPath(new URL('.',import.meta.url)));
const files={ '.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.ttf':'font/ttf' };
const port=Number(process.env.PORT || 4173);
const host=process.env.HOST || '127.0.0.1';
const server=createServer(async (req,res) => {
  try {
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if (!file.startsWith(root+sep) || !files[extname(file)] || !(await stat(file)).isFile()) {
      res.writeHead(404).end(); return;
    }
    res.writeHead(200,{ 'Content-Type':files[extname(file)],'Cache-Control':'no-cache' });
    createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
});
server.listen(port,host,()=>console.log('Orchard Dispatch · http://'+host+':'+port));
