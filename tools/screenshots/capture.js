// Nimmt die App-Ansichten für die Store-Screenshots auf (Web-Build + Demo-Schrank). Siehe README.md.
const { chromium } = require('playwright');const L=require('./lib');const seed=require('./seed');const fs=require('fs');
const HIDE=['notice-open-profile','notice-api-key','season-swap','setup-card','weather-setup','style-quiz-teaser','tryon-hint','nav-hint-ok'];
const css0=HIDE.map(t=>`[data-testid="${t}"]`).join(',')+'{display:none!important}';const css=css0;
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:430,height:932},deviceScaleFactor:3,locale:'de-DE',timezoneId:'Europe/Berlin'});
await c.addInitScript(()=>{const D=Date;const fixed=D.parse('2026-12-12T08:40:00+01:00');const off=fixed-D.now();
 globalThis.Date=class extends D{constructor(...a){if(a.length)super(...a);else super(D.now()+off)}static now(){return D.now()+off}};});
const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto((process.env.SHOT_URL||'http://localhost:8090')+'/?demo=1&type=women');await p.waitForTimeout(7000);
const j=JSON.parse(await L.getKV(p,'wardrobe-v1'));j.state=seed(j.state);await L.setKV(p,'wardrobe-v1',JSON.stringify(j));
const shot=async(name,url,fn)=>{await p.goto((process.env.SHOT_URL||'http://localhost:8090')+''+url);await p.addStyleTag({content:css});await p.waitForTimeout(3500);if(fn)await fn();await p.addStyleTag({content:css});await p.evaluate(()=>{for(const el of document.querySelectorAll('div')){if(el.children.length===0&&/API-Schlüssel/.test(el.textContent)){let e=el;while(e&&e.getBoundingClientRect().height<50)e=e.parentElement;e.style.display='none'}if(el.children.length===0&&/^(Katalogbild per KI|Für Backprints)/.test(el.textContent.trim())){el.parentElement.style.display='none'}if(el.children.length===0&&/^Rückseite mit Motiv/.test(el.textContent.trim())){let b=el;while(b&&b.getAttribute('role')!=='button')b=b.parentElement;if(b)b.style.display='none'}}});await p.evaluate(()=>{const w=document.querySelector('[data-testid="weather-setup-dismiss"]');if(w){let e=w;for(let k=0;k<3;k++){e=e.parentElement;if(e.getBoundingClientRect().height>40)break}e.style.display='none'}});await p.waitForTimeout(500);await p.screenshot({path:`${__dirname}/raw/${name}.png`});console.log('ok',name)};
fs.mkdirSync(__dirname+'/raw',{recursive:true});
const only=process.argv.slice(2);const want=n=>!only.length||only.includes(n);
if(want('schrank'))await shot('schrank','/',async()=>{console.log('url',p.url(),!!(await p.$('[data-testid="wardrobe-grid"]')));{await p.locator('[data-testid="tab-index"]').click();await p.waitForTimeout(2500)}});
if(want('heute'))await shot('heute','/today');
const img='data:image/png;base64,'+fs.readFileSync(__dirname+'/studio-tryon.png').toString('base64');
if(want('studio'))await shot('studio','/studio',async()=>{await p.evaluate((img)=>{
  const btn=[...document.querySelectorAll('div')].find(d=>d.textContent.trim()==='Eigenes Foto'&&d.children.length<3);
  let c=btn;while(c&&!(c.getBoundingClientRect().width>300&&c.getBoundingClientRect().height>400))c=c.parentElement;
  const r=c.getBoundingClientRect();
  const w=document.createElement('div');Object.assign(w.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',borderRadius:getComputedStyle(c).borderRadius,overflow:'hidden',zIndex:5,background:'linear-gradient(90deg,#D1CFD0,#DAD8D9 50%,#D6D4D5)'});
  const i=document.createElement('img');i.src=img;Object.assign(i.style,{width:'100%',height:'100%',objectFit:'contain',maskImage:'linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent)',webkitMaskImage:'linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent)'});
  w.appendChild(i);document.body.appendChild(w);
  // Bedienelemente (Eigenes Foto, Pfeile) über das Bild klonen
  [...c.querySelectorAll('[role=button]')].forEach(b=>{const br=b.getBoundingClientRect();if(br.width<10)return;const k=b.cloneNode(true);Object.assign(k.style,{position:'fixed',left:br.left+'px',top:br.top+'px',width:br.width+'px',height:br.height+'px',zIndex:6,margin:0});document.body.appendChild(k)});

  for(const el of document.querySelectorAll('div')){const t=el.textContent.trim();if(el.children.length===0&&['Speichern','Echt anziehen','Heute tragen'].includes(t)){let b=el;while(b&&b.getAttribute('role')!=='button')b=b.parentElement;if(!b)continue;b.style.opacity='1';b.querySelectorAll('*').forEach(x=>{x.style.opacity='1'});
    if(t==='Heute tragen'){b.style.backgroundColor='#141414';b.querySelectorAll('div').forEach(x=>{x.style.color='#fff'})}else{b.style.backgroundColor='#F4F3F0';b.querySelectorAll('div').forEach(x=>{x.style.color='#141414'})}}}
},img)});
if(want('planer'))await shot('planer','/planner');
if(want('check'))await shot('check','/?view=check');
if(want('tagebuch'))await shot('tagebuch','/diary');
if(want('recap'))await shot('recap','/recap/2026-11');
if(want('style'))await shot('style','/style');
if(want('week'))await shot('week','/week');
const tweed=j.state.garments.find(g=>g.name.startsWith('Cremefarbene Tweed')).id;
if(want('detail'))await shot('detail','/garment/'+tweed);
if(want('detail2'))await shot('detail2','/garment/'+tweed,async()=>{await p.mouse.move(215,500);await p.mouse.wheel(0,700);await p.waitForTimeout(800)});
await b.close()})();
