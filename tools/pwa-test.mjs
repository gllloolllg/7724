import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
let release=1;
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  const type={js:'text/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml',png:'image/png'};
  if(!/^(?:articles\/)?[\w.-]+$/.test(path)){res.writeHead(404).end();return}
  res.setHeader('Content-Type',type[path.split('.').pop()]||'application/json');
  res.setHeader('Cache-Control','no-store');
  if(path==='firebase-config.json') return res.end('{}');
  if(path==='sw.js') return res.end(readFileSync('docs/sw.js','utf8').replace('7724-', '7724-'+release+'-'));
  if(path==='index.html')return res.end(readFileSync('docs/index.html','utf8').replace('<body>',`<body data-release="${release}">`));
  try {res.end(readFileSync('docs/'+path))} catch {res.writeHead(404).end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try {
  const p=await browser.newPage();
  p.setDefaultTimeout(12000);
  await p.goto('http://127.0.0.1:'+server.address().port+'/#invite');
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await p.fill('#name','なな');
  release++;
  await p.evaluate(()=>window.dispatchEvent(new Event('online')));
  await p.waitForSelector('body[data-release="2"] #name');
  assert.equal(await p.inputValue('#name'),'なな');
  assert(p.url().endsWith('#invite'));
  await p.click('[data-a="create"]');
  await p.click('[data-a="start"]');
  await p.waitForSelector('.reveal');
  release++;
  await p.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()});
  await p.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting);
  assert.equal(await p.locator('.upgrade').count(),0);
  assert.equal(await p.getAttribute('body','data-release'),'2');
  console.log('title auto-update, name, hash, in-game deferral ok');
} finally {await browser.close();server.close()}
