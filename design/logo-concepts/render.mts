import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const recipes = (await readdir(join(root, 'recipes'))).filter(name => name.endsWith('.json')).sort();
if (recipes.length !== 10) throw new Error('Expected ten logo concepts');
const cards: string[] = [];
for (const [index, file] of recipes.entries()) {
  const id = file.slice(0, -5);
  const recipe = JSON.parse(await readFile(join(root, 'recipes', file), 'utf8'));
  const mark = (await readFile(join(root, 'build', id, 'mark.svg'), 'utf8')).replace('<svg ', '<svg class="mark" ').replaceAll('#151515', 'currentColor');
  const word = (await readFile(join(root, 'build', id, 'wordmark.svg'), 'utf8')).replace('<svg ', '<svg class="word" ').replaceAll('#151515', 'currentColor');
  cards.push(`<article><div class="label"><span>${String(index+1).padStart(2,'0')}</span><h2>${escape(recipe.title)}</h2></div><div class="identity">${mark}${word}</div><div class="bottom"><p>${escape(recipe.idea)}</p><div class="tiny"><div>${mark}</div><div class="inverse">${mark}</div></div></div></article>`);
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Supercuts — ten logo concepts</title><style>
*{box-sizing:border-box}body{margin:0;background:#f3f2ee;color:#0c0f10;font-family:Arial,sans-serif}main{width:1480px;padding:56px}header{height:164px;display:flex;justify-content:space-between;align-items:flex-start}h1{font-size:66px;letter-spacing:-5px;line-height:1;margin:0 0 20px;font-weight:800}header p{font-size:18px;margin:0;color:#4e5354;letter-spacing:.1px}.badge{padding:13px 17px;border:1px solid #9b4d29;color:#9b4d29;font-size:12px;letter-spacing:1.8px;margin-top:7px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}article{height:300px;background:white;border:1px solid #dedfda;padding:25px 28px;display:flex;flex-direction:column}.label{display:flex;gap:13px;align-items:center}.label span{font-size:12px;color:#9b4d29;letter-spacing:1px}h2{font-size:15px;line-height:1;margin:0;font-weight:600;letter-spacing:.1px}.identity{flex:1;display:flex;align-items:center;justify-content:center;gap:27px;padding-top:12px}.identity>.mark{width:83px;height:83px;flex-shrink:0;overflow:visible}.identity>.word{width:285px;height:58px;overflow:visible}.bottom{display:flex;gap:20px;align-items:flex-end;justify-content:space-between}.bottom p{font-size:14px;line-height:1.45;max-width:430px;margin:0;color:#575d5f}.tiny{display:flex;gap:6px}.tiny>div{width:33px;height:33px;display:flex;align-items:center;justify-content:center;border:1px solid #e3e5e2}.tiny .mark{width:20px;height:20px}.inverse{background:#0c0f10;color:white;border-color:#0c0f10!important}footer{height:64px;display:flex;justify-content:space-between;align-items:flex-end;color:#696f70;font-size:11px;letter-spacing:1.2px}@page{size:1480px 1912px;margin:0}
</style><main><header><div><h1>supercuts</h1><p>Ten bold, minimal directions for private agent-to-agent settlement.</p></div><div class="badge">LOGO EXPLORATIONS / 01–10</div></header><div class="grid">${cards.join('')}</div><footer><span>SYMBOL + WORDMARK + SMALL-SIZE PREVIEW</span><span>SUPERCUTS / NOVEMBER 2026</span></footer></main></html>`;
await writeFile(join(root, 'comparison.html'), html);
const helper = await import(pathToFileURL(join(homedir(), '.codex', 'skills', 'build-design-system', 'scripts', 'find-chromium.mjs')).href);
const launched = await helper.launchChromium({}, {root:resolve('.')});
if (!launched.browser) throw new Error(launched.error);
const browser = launched.browser;
try {
  const page = await browser.newPage({viewport:{width:1480,height:1912},deviceScaleFactor:1.5});
  await page.goto(pathToFileURL(join(root,'comparison.html')).href);
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => [...document.querySelectorAll('article')].filter(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight).length);
  if (overflow) throw new Error(`${overflow} cards overflow`);
  await page.screenshot({path:join(root,'supercuts-10-logo-ideas.png'),fullPage:true});
  await page.pdf({path:join(root,'supercuts-10-logo-ideas.pdf'),width:'1480px',height:'1912px',printBackground:true});
  await mkdir(join(root,'previews'),{recursive:true});
  const elements=page.locator('article');
  for (let i=0;i<10;i++) await elements.nth(i).screenshot({path:join(root,'previews',`${recipes[i].slice(0,-5)}.png`)});
  console.log('Rendered ten concepts, comparison PNG and PDF; no card overflow');
} finally {await browser.close();}
