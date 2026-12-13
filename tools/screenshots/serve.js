// Statischer Server mit SPA-Fallback für dist
const http=require('http'),fs=require('fs'),path=require('path');
const root=process.argv[2];const port=+process.argv[3]||8090;
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.json':'application/json','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2'};
http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);let f=path.join(root,p);
if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){f=path.join(root,'index.html')}
r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(port);
