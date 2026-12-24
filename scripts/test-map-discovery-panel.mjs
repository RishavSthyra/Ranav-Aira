import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,readFile,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const output=await mkdtemp(path.join(tmpdir(),'aira-map-discovery-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--no-first-run','--remote-debugging-port=0',
  `--user-data-dir=${output}`,'--enable-unsafe-swiftshader','about:blank',
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try {
  let port;
  for(let i=0;i<60;i++){try{port=(await readFile(path.join(output,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(200);}}
  assert(port);
  const targets=await(await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  let id=0;
  const pending=new Map(),errors=[];
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);});
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const requestId=++id,timer=setTimeout(()=>reject(new Error('Timeout '+method)),120000);
    pending.set(requestId,m=>{clearTimeout(timer);if(m.error)reject(new Error(JSON.stringify(m.error)));else resolve(m.result);});
    socket.send(JSON.stringify({id:requestId,method,params}));
  });
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const waitFor=async(expression,label)=>{for(let i=0;i<180;i++){if(await evaluate(expression))return;await sleep(500);}throw new Error(label+'\n'+await evaluate('document.body.innerText.slice(-1500)'));};
  const shot=async name=>writeFile(path.join(output,name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await send('Page.enable');await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://localhost:3000/area-map'});
  await waitFor(`!!document.querySelector('aside[aria-label="Explore the neighbourhood"]')`,'Discovery panel');
  await sleep(3500);
  for(const [width,height] of [[1280,720],[1366,768],[1024,768],[1920,1080]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(700);
    const info=await evaluate(`(()=>{
      const panel=document.querySelector('aside[aria-label="Explore the neighbourhood"]');
      const rect=panel.getBoundingClientRect();const filters=panel.querySelector('[data-map-panel="filters"]');
      return {width:rect.width,top:rect.top,bottom:rect.bottom,listHeight:panel.querySelector('[data-map-panel="places"]').getBoundingClientRect().height,
        categories:filters.querySelectorAll('button[aria-pressed]').length,active:filters.querySelectorAll('[aria-pressed="true"]').length,
        noClip:[...filters.querySelectorAll('button[aria-pressed]')].every(b=>b.scrollWidth<=b.clientWidth),
        roundedTiles:[...filters.querySelectorAll('button[aria-pressed]')].every(b=>{const s=getComputedStyle(b);return s.flexDirection==='column'&&parseFloat(s.borderRadius)>=18&&s.transitionDuration==='0s';}),
        columns:getComputedStyle(filters.querySelector('[aria-label="Place categories"]')).gridTemplateColumns.split(' ').length,
        bright:[...filters.querySelectorAll('button[aria-pressed]')].every(b=>getComputedStyle(b).color==='rgb(255, 255, 255)'&&getComputedStyle(b.querySelector('svg')).color==='rgb(255, 255, 255)'),
        blur:getComputedStyle(panel).backdropFilter,values:[...filters.querySelectorAll('select')].map(s=>s.value),overflow:document.documentElement.scrollWidth>innerWidth};
    })()`);
    assert.equal(info.categories,12);assert.equal(info.active,12);
    assert.deepEqual(info.values,['all','nearest','3d']);
    assert(info.width<=(width<1440?320:360));assert(info.top>=0&&info.bottom<=height+1);
    assert(info.listHeight>=220);assert(info.noClip&&!info.overflow);assert(info.blur.includes('18px'));
    assert(info.roundedTiles,'Category tiles should be rounded with stacked icons and no animation');assert.equal(info.columns,4);assert(info.bright,'Selected text and icons should be bright white');
    await shot('map-'+width);
  }
  await evaluate(`document.querySelector('[data-map-panel="filters"] button[aria-pressed]').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-map-panel="filters"] [aria-pressed="true"]').length`),11);
  assert(await evaluate(`(()=>{const buttons=document.querySelectorAll('[data-map-panel="filters"] button[aria-pressed]');return getComputedStyle(buttons[0]).backgroundColor!==getComputedStyle(buttons[1]).backgroundColor;})()`));
  await evaluate(`document.querySelector('button[aria-label="Clear all categories"]').click()`);
  await evaluate(`document.querySelector('button[aria-label="Collapse map categories"]').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-map-panel="filters"] button[aria-pressed]').length`),0);
  await evaluate(`document.querySelector('button[aria-label="Expand map categories"]').click()`);
  await waitFor(`!!document.querySelector('[data-map-panel="filters"] button[aria-pressed]')`,'Categories expanded');
  await evaluate(`document.querySelector('[data-map-panel="filters"] button[aria-pressed]').click()`);
  await waitFor(`!!document.querySelector('[data-map-panel="places"] button')`,'Park results');
  await evaluate(`document.querySelector('[data-map-panel="places"] button').click()`);
  await waitFor(`!!document.querySelector('[data-map-panel="details"]')`,'Place details open');
  await evaluate(`document.querySelector('button[aria-label="Close selected place details"]').click()`);
  await waitFor(`!!document.querySelector('button[aria-label="Close sidebar"]')`,'Return to discovery');
  await evaluate(`document.querySelector('button[aria-label="Close sidebar"]').click()`);
  await waitFor(`!!document.querySelector('button[aria-label="Open sidebar"]')`,'Sidebar closed');
  await evaluate(`document.querySelector('button[aria-label="Open sidebar"]').click()`);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(700);
  await evaluate(`document.querySelector('button[aria-label="Open map filters"]').click()`);
  await waitFor(`!!document.querySelector('#compact-map-filter-drawer')`,'Mobile filters');
  assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
  assert.equal(await evaluate(`document.querySelectorAll('#compact-map-filter-drawer [aria-pressed]').length`),12);
  await shot('map-mobile');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',screenshots:output,errors},null,2));
}finally{socket?.close();chrome.kill();}
