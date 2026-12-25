const {chromium}=require('playwright-core');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    await page.goto('file:///'+path.resolve('index.html').replaceAll('\\','/'));
    await page.waitForTimeout(7000);
    await page.screenshot({path:process.env.SCREENSHOT_PATH||'preview.png'});
    await page.locator('#sound').click();
    await page.waitForFunction(()=>document.getElementById('sound').getAttribute('aria-pressed')==='true');
    await page.locator('#sound').click();
    await page.waitForFunction(()=>document.getElementById('sound').getAttribute('aria-pressed')==='false');
    await page.locator('#fortView').click();
    await page.waitForFunction(()=>document.getElementById('fortView').getAttribute('aria-pressed')==='true');
    if(process.env.VIEW_SCREENSHOT){
      await page.waitForTimeout(2500);await page.screenshot({path:process.env.VIEW_SCREENSHOT});
    }
    await page.locator('#fortView').click();
    if(errors.length)throw new Error(errors.join('\n'));
    if(await page.locator('#title').textContent()!=='Torna')throw new Error('Chapter did not initialize');
    console.log('WebGL scene initialized without browser errors.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
