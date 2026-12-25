// Test-only bundle exposes state controls. The production bundle has no test hooks.
const esbuild=require('esbuild');
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const result=await esbuild.build({
    entryPoints:['src/scene.js'],bundle:true,format:'iife',write:false,
    plugins:[{name:'campaign-test',setup(build){
      build.onLoad({filter:/src[\\/]scene\.js$/},args=>({
        loader:'js',resolveDir:path.dirname(args.path),
        contents:fs.readFileSync(args.path,'utf8')+`
          globalThis.campaignTest={
            state:()=>({phase,chapter,open,shopOpen,totalScore,mavalaPower,coins,accessories,
              gate:sites[chapter].gate,arrival:sites[chapter].arrival,
              origin:origins[chapter],secured:[...securedForts],
              remoteForts:remoteLayer.children.length,
              activeFlag:!!flags[0]?.mesh.userData.maratha,
              remoteFlags:remoteLayer.children.map(g=>{
                let owner=false;g.traverse(o=>{if(o.name==='fort-flag')owner=!!o.userData.maratha});return owner;
              }),
              flags:(()=>{let n=0;scene.traverse(o=>{if(o.name==='fort-flag')n++});return n})()}),
            visit:()=>{const s=current();player.set(s.x,0,s.z);interact()},
            approach:()=>{const s=current();player.set(s.x,0,s.z)},
            position:()=>({x:player.x,z:player.z}),
            next,
            finishFlag:()=>{if(flagChangeStart)flagChangeStart=performance.now()-2500},
            shorten:()=>{if(phase==='battle')battleTime=BATTLE_DURATION-.001;
              else if(phase==='travel')activityTime=TRAVEL_DURATION-.001;
              else if(phase==='march')activityTime=MARCH_DURATION-.001;
              else if(phase==='trainingActive')activityTime=7.999;
              else if(phase==='restActive')activityTime=4.999}
          };
        `
      }));
    }}]
  });
  const browser=await chromium.launch({
    executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  try{
    const page=await browser.newPage({viewport:process.env.GAMEPLAY_SCREENSHOT
      ?{width:1280,height:800}:{width:800,height:600}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const html=fs.readFileSync('index.html','utf8').replace(/<script[^>]*><\/script>/g,'').replace(/<link[^>]*>/g,'');
    await page.setContent(html);await page.addStyleTag({path:'style.css'});
    await page.addScriptTag({content:result.outputFiles[0].text});
    const state=()=>page.evaluate(()=>campaignTest.state());
    if(process.env.MAP_SCREENSHOT){
      await page.locator('#mapExpand').click();
      await page.waitForTimeout(1200);
      await page.screenshot({path:process.env.MAP_SCREENSHOT});
      await page.locator('#mapExpand').click();
    }
    const visit=()=>page.evaluate(()=>campaignTest.visit());
    const next=()=>page.evaluate(()=>campaignTest.next());
    const shorten=async phase=>{
      await page.evaluate(()=>campaignTest.shorten());
      await page.waitForFunction(p=>campaignTest.state().phase!==p,phase,{timeout:60000});
    };
    const gates=new Set();
    for(let chapter=0;chapter<3;chapter++){
      assert.equal((await state()).chapter,chapter);
      assert.equal((await state()).remoteForts,2);
      assert.equal((await state()).flags,3);
      assert.equal((await state()).activeFlag,false);
      assert.equal((await state()).remoteFlags.filter(Boolean).length,chapter);
      assert.ok((await state()).arrival[1]>(await state()).gate[1]);
      gates.add(JSON.stringify((await state()).gate));
      await visit();await next();
      for(let i=0;i<3;i++)await visit();
      assert.equal((await state()).phase,'ready');
      await visit();assert.equal((await state()).open,true);
      await next();assert.equal((await state()).phase,'march');
      await shorten('march');assert.equal((await state()).phase,'battle');
      if(chapter===0&&process.env.GAMEPLAY_SCREENSHOT){
        await page.waitForTimeout(2500);
        await page.screenshot({path:process.env.GAMEPLAY_SCREENSHOT});
      }
      if(chapter===0&&process.env.BATTLE_SCREENSHOT){
        await page.waitForTimeout(4000);await page.screenshot({path:process.env.BATTLE_SCREENSHOT});
      }
      await shorten('battle');assert.equal((await state()).phase,'finish');
      assert.ok((await state()).secured.includes(chapter));
      await page.evaluate(()=>campaignTest.finishFlag());
      await page.waitForFunction(()=>campaignTest.state().activeFlag);
      if(process.env.FORT_SCREENSHOTS){
        await page.evaluate(()=>setTimeout(()=>{},0));
        await page.locator('#settingsGear').click();
        await page.locator('#fortView').click();
        await page.waitForTimeout(2500);
        await page.screenshot({path:process.env.FORT_SCREENSHOTS+'-'+chapter+'.png'});
        await page.locator('#settingsGear').click();
        await page.locator('#fortView').click();
      }
      await visit();await next();assert.equal((await state()).phase,'training');
      await visit();
      if(process.env.TRAINING_SCREENSHOTS){
        await page.waitForTimeout(2000);
        await page.screenshot({path:process.env.TRAINING_SCREENSHOTS+'-'+chapter+'.png'});
      }
      await shorten('trainingActive');
      assert.equal((await state()).phase,'shop');
      await visit();assert.equal((await state()).shopOpen,true);
      if(chapter===0&&process.env.INTERIOR_SCREENSHOT){
        await page.waitForTimeout(2000);
        await page.screenshot({path:process.env.INTERIOR_SCREENSHOT});
      }
      await page.locator('#items button').first().click();
      await page.locator('#shopDone').click();
      await visit();await shorten('restActive');
      assert.equal((await state()).phase,'depart');
      const powerBeforeDeparture=(await state()).mavalaPower;
      await visit();
      if(chapter<2){
        assert.equal((await state()).phase,'travel');
        await shorten('travel');
        assert.equal((await state()).chapter,chapter+1);
      }
      assert.equal((await state()).mavalaPower,powerBeforeDeparture);
    }
    const final=await state();
    assert.equal(gates.size,3);
    assert.equal(final.totalScore,390);assert.equal(final.accessories,3);
    assert.equal(errors.length,0,errors.join('\n'));
    await page.close();
    const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await mobile.setContent(html);await mobile.addStyleTag({path:'style.css'});
    await mobile.addScriptTag({content:result.outputFiles[0].text});
    if(process.env.MOBILE_SCREENSHOT){
      await mobile.waitForTimeout(1200);
      await mobile.screenshot({path:process.env.MOBILE_SCREENSHOT});
    }
    assert.equal(await mobile.locator('#mapPanel').evaluate(e=>e.open),false);
    for(const selector of ['#settingsGear','#interact','[data-key="w"]','[data-key="a"]','[data-key="s"]','[data-key="d"]']){
      const box=await mobile.locator(selector).boundingBox();
      assert.ok(box&&box.width>=44&&box.height>=44,'Small or missing touch target: '+selector);
      assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=390&&box.y+box.height<=844);
    }
    await mobile.locator('#settingsGear').tap();
    assert.equal(await mobile.locator('#settings').evaluate(e=>e.hidden),false);
    for(const selector of ['#sound','#fortView','#restart','#closeSettings']){
      const box=await mobile.locator(selector).boundingBox();
      assert.ok(box&&box.height>=44,'Small settings target: '+selector);
    }
    await mobile.locator('#sound').tap();
    assert.equal(await mobile.locator('#sound').getAttribute('aria-pressed'),'true');
    await mobile.locator('#sound').tap();
    await mobile.locator('#restart').tap();
    await mobile.locator('#cancelRestart').tap();
    await mobile.locator('#closeSettings').tap();
    assert.equal(await mobile.locator('#settings').evaluate(e=>e.hidden),true);
    const session=await mobile.context().newCDPSession(mobile);
    const up=await mobile.locator('[data-key="w"]').boundingBox();
    const before=await mobile.evaluate(()=>campaignTest.position());
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:up.x+up.width/2,y:up.y+up.height/2}]});
    await mobile.waitForTimeout(700);
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const after=await mobile.evaluate(()=>campaignTest.position());
    assert.ok(Math.hypot(after.x-before.x,after.z-before.z)>.01,'Touch movement did not work');
    await mobile.locator('summary').tap();
    await mobile.locator('#mapExpand').tap();
    assert.equal(await mobile.locator('#mapExpand').getAttribute('aria-expanded'),'true');
    await mobile.locator('#mapExpand').tap();
    await mobile.evaluate(()=>campaignTest.approach());
    await mobile.locator('#interact').tap();
    assert.equal(await mobile.locator('#dialog').evaluate(e=>e.hidden),false);
    await mobile.locator('#next').tap();
    assert.equal((await mobile.evaluate(()=>campaignTest.state())).phase,'harvest');
    await mobile.close();
    console.log('All three camp, march, encounter, training, shop, rest and departure cycles passed.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
