// Gestaltet Store-Screenshots: Überschrift + Handy mit echter App-Ansicht
const { chromium } = require('playwright');const fs=require('fs');const path=require('path');
const font='file://'+path.resolve(__dirname,'../../assets/fonts/DMSerifDisplay-Regular.ttf');
const SLIDES=[
 ['schrank','Dein Schrank.<br>Schön wie ein Onlineshop','Foto machen – Tuckly macht ein Shop-Foto daraus.'],
 ['heute','Nie wieder „Ich hab<br>nichts anzuziehen“.','Jeden Morgen Outfits aus deinem Schrank, passend zu Anlass und Wetter.'],
 ['studio','Erst anprobieren,<br>dann anziehen.','Kombiniere deine Teile am Modell und probiere Looks fotorealistisch an.'],
 ['detail','Jedes Teil<br>im Blick.','Marke, Preis und wie oft du es trägst – automatisch erkannt.'],
 ['tagebuch','Trag ein,<br>was du trägst.','Mit jedem Tag lernt Tuckly deinen Stil besser kennen.'],
 ['recap','Dein Monat<br>im Schrank.','Lieblingsteile, Farben und Serien im Rückblick.'],
];
const html=(W,H,img,title,sub)=>{
 const s=W/1290; // Maßstab
 const top=H*0.055+W*0.078*2.35+W*0.034*2.9;const phoneW=Math.min(W*0.74,Math.round((H-top-H*0.03)/2.225));
 return `<style>@font-face{font-family:DMS;src:url(${font})}*{box-sizing:border-box;margin:0}
 body{width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(180deg,#F7F4EE 0%,#EFEAE1 100%);font-family:Inter,system-ui,sans-serif;position:relative}
 .t{position:absolute;left:0;right:0;top:${H*0.055}px;text-align:center;font-family:DMS;color:#141414;font-size:${W*0.078}px;line-height:1.08;letter-spacing:-0.01em}
 .s{position:absolute;left:${W*0.11}px;right:${W*0.11}px;top:${H*0.055+W*0.078*2.35}px;text-align:center;color:#6B6A66;font-size:${W*0.034}px;line-height:1.35}
 .dot{display:inline-block;width:${W*0.012}px;height:${W*0.012}px;border-radius:50%;background:#8A6A3F;margin:0 0 ${W*0.004}px ${W*0.008}px}
 .ph{position:absolute;left:50%;transform:translateX(-50%);top:${top}px;width:${phoneW}px;height:${phoneW*2.225}px;border-radius:${phoneW*0.14}px;background:#121212;padding:${phoneW*0.028}px;box-shadow:0 ${W*0.03}px ${W*0.08}px rgba(60,45,25,.22),0 0 0 ${W*0.003}px #3a3a3a inset}
 .sc{width:100%;height:100%;border-radius:${phoneW*0.115}px;overflow:hidden;background:#fff;position:relative}
 .sb{height:${phoneW*0.12}px;display:flex;align-items:center;justify-content:space-between;padding:0 ${phoneW*0.085}px;font-weight:600;font-size:${phoneW*0.04}px;color:#141414}
 .isl{position:absolute;top:${phoneW*0.025}px;left:50%;transform:translateX(-50%);width:${phoneW*0.29}px;height:${phoneW*0.085}px;border-radius:99px;background:#000}
 .sc img{width:100%;display:block}
 .ic{display:flex;gap:${phoneW*0.012}px;align-items:center}
 .bat{width:${phoneW*0.06}px;height:${phoneW*0.028}px;border:2px solid #141414;border-radius:${phoneW*0.008}px;padding:1px}.bat i{display:block;height:100%;width:80%;background:#141414;border-radius:2px}
 </style>
 <div class="t">${title}${title.endsWith('“')?'':'<span class="dot"></span>'}</div><div class="s">${sub}</div>
 <div class="ph"><div class="sc"><div class="sb"><span>9:41</span><span class="ic">
 <svg width="${phoneW*0.045}" height="${phoneW*0.03}" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
 <span class="bat"><i></i></span></span></div><div class="isl"></div><img src="${img}"></div></div>`};
(async()=>{const b=await chromium.launch();
 const targets=[['ios-6.9',1290,2796],['play',1080,1920]];
 for(const [dir,W,H] of targets){fs.mkdirSync(`${__dirname}/out/${dir}`,{recursive:true});const p=await b.newPage({viewport:{width:W,height:H}});
  for(const [i,[n,t,s]] of SLIDES.entries()){const img='data:image/png;base64,'+fs.readFileSync(`${__dirname}/raw/${n}.png`).toString('base64');
   await p.setContent(html(W,H,img,t.replace(/\.$/,''),s));await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(200);
   await p.screenshot({path:`${__dirname}/out/${dir}/${i+1}-${n}.png`});}
  await p.close()}
 await b.close()})();
