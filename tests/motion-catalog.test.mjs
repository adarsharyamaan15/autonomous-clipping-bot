import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {MOTION_CATALOG, presetIds, selectMotionPresets} from '../lib/motion-catalog.mjs';
import {cameraFilter} from '../lib/motion-browser.mjs';
import {run} from '../lib/core.mjs';
test('54 catalog presets: deterministic selection and compatible media',()=>{
 assert.equal(MOTION_CATALOG.length,54);
 for(let i=0;i<40;i++){
  const options={seed:'example',kind:'video'};
  const a=selectMotionPresets({narration:'Example'},i,options);
  assert.deepEqual(a,selectMotionPresets({narration:'Example'},i,options));
  assert.equal(a.shotStyle,'full-bleed');assert.equal(a.cameraMove,'hold');
  assert.ok(presetIds('text').includes(a.textAnimation));
 }
});
test('every canvas preset renders and changes over time',{timeout:60000},async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.setContent('<canvas width="360" height="640"></canvas>');
 await page.evaluate(()=>{window.U={clamp:(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),lerp:(a,b,p)=>a+(b-a)*p};});
 for(const file of ['vendor/huashu/motion.js','vendor/huashu/typo.js','lib/motion-presets.js'])await page.addScriptTag({content:fs.readFileSync(file,'utf8')});
 assert.deepEqual(errors,[], 'Motion helpers must load without browser errors');
 const results=await page.evaluate(async entries=>{
  const canvas=document.querySelector('canvas'),c=canvas.getContext('2d');
  const source=document.createElement('canvas');source.width=640;source.height=360;
  const s=source.getContext('2d');for(let i=0;i<16;i++){s.fillStyle=`hsl(${i*22},65%,55%)`;s.fillRect(i*40,0,40,360);}const img=new Image();img.src=source.toDataURL();await img.decode();
  return entries.map(({id,category})=>{
   const frames=[.04,.3,.7].map(t=>{
    c.clearRect(0,0,360,640);
    if(category==='text')StudioPresets.text(c,id,'Motion story',25,120,36,t,{line:0});
    if(category==='composition')StudioPresets.photo(c,id,img,t,360,640,1);
    if(category==='effect')StudioPresets.effect(c,id,t,360,640,'#DFFF77','SCENE 1');
    return canvas.toDataURL();
   });return {id,unique:new Set(frames).size};
  });
 },MOTION_CATALOG.filter(p=>['text','composition','effect'].includes(p.category)));
 for(const result of results)assert.ok(result.unique>1,result.id+' must animate');
 }finally{await browser.close();}
});
test('all eight camera moves produce changing frames',{timeout:60000},async()=>{
 for(const move of presetIds('camera')){
 const hashes=await run('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=640x360:rate=30:duration=0.6','-vf',cameraFilter(180,320,18,.5,move),'-frames:v','18','-f','framemd5','-']);
 assert.ok(new Set(hashes.split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split(',').at(-1))).size>1,move);
 }
});
