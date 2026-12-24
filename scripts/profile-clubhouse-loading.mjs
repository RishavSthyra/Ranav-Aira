import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const label = process.argv[2] || 'current';
const tour = process.argv[3] || 'clubhouse';
assert(['clubhouse', 'exterior'].includes(tour), 'Expected clubhouse or exterior');
const assetPrefix = `/${tour}-panos-v1/`;
const firstFolder = tour === 'clubhouse' ? 'PANO.00001' : 'panos.00000';
const nextFolder = tour === 'clubhouse' ? 'PANO.00002' : 'panos.00001';
const nextNode = tour === 'clubhouse' ? 'CLUBHOUSE_PANO_01_F0002' : 'Exterior_PANO_Spline_F0001';
const output = await mkdtemp(path.join(tmpdir(), `aira-${tour}-profile-`));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${output}`,'--enable-unsafe-swiftshader','about:blank'], {windowsHide:true,stdio:'ignore'});
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try {
  let port;
  for(let i=0;i<50;i++){try{port=(await readFile(path.join(output,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await sleep(200);}}
  const targets=await(await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  let id=0;const pending=new Map(), requests=new Map(), errors=[];
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}
    if(m.method==='Network.requestWillBeSent'&&m.params.request.url.includes(assetPrefix)) requests.set(m.params.requestId,{url:m.params.request.url,start:m.params.timestamp,priority:m.params.request.initialPriority});
    const record=requests.get(m.params?.requestId);
    if(record&&m.method==='Network.responseReceived'){record.status=m.params.response.status;record.cache=m.params.response.headers['cf-cache-status'];record.ttfbMs=(m.params.timestamp-record.start)*1000;}
    if(record&&m.method==='Network.loadingFinished'){record.durationMs=(m.params.timestamp-record.start)*1000;record.bytes=m.params.encodedDataLength;}
    if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,m=>m.error?reject(new Error(JSON.stringify(m.error))):resolve(m.result));socket.send(JSON.stringify({id:n,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const wait=async expression=>{for(let i=0;i<300;i++){if(await evaluate(expression))return;await sleep(100);}throw new Error('Viewer timed out');};
  await send('Page.enable');await send('Network.enable');await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  const started=Date.now();
  await send('Page.navigate',{url:`http://localhost:3000/${tour}-walkthrough`});
  await wait(`!!document.querySelector('[data-exterior-navigation-ready="true"]')`);
  const readyMs=Date.now()-started;
  await evaluate(`(()=>{let f=document.querySelector('[data-exterior-navigation-ready]');f=f[Object.keys(f).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return)for(let h=f.memoizedState;h;h=h.next){const v=h.memoizedState?.current;if(v?.renderer&&v?.getPosition){window.profileViewer=v;v.getPlugin('autorotate').stop();return;}}})()`);
  await sleep(10000);
  const initial=[...requests.values()].map(r=>({...r}));
  if (label !== 'before') {
    assert(initial.every(r => [firstFolder, nextFolder].some(folder => r.url.includes(`${folder}/`))), 'Startup only loads the active panorama and next preview');
    assert(initial.filter(r => r.url.includes('/tiles/')).every(r => r.url.includes(`${firstFolder}/`)), 'No background tiles from other panoramas');
    assert.equal(await evaluate(`document.querySelectorAll('[data-pano-node] img').length`), 0, 'Closed scene menu downloads no thumbnails');
    assert.equal(await evaluate(`window.profileViewer.state.textureData.panorama.width`), 12288, 'Full 12K tile quality is retained');
  }
  const transitionStarted=Date.now();
  await evaluate(`document.querySelector('[data-pano-node="${nextNode}"]').click()`);
  await wait(`document.querySelector('[data-exterior-pano-devtool]')?.textContent.includes('${nextFolder}')&&document.querySelector('[data-flythrough-phase]')?.dataset.flythroughPhase==='idle'`);
  const transitionMs=Date.now()-transitionStarted;
  await evaluate(`window.profileViewer.getPlugin('autorotate').stop()`);
  await sleep(5000);
  const summarize=records=>({requests:records.length,uniqueUrls:new Set(records.map(r=>r.url)).size,transferredMB:records.reduce((sum,r)=>sum+(r.bytes||0),0)/1e6,tiles:records.filter(r=>r.url.includes('/tiles/')).length,panos:[...new Set(records.map(r=>decodeURIComponent(r.url).match(/panos?\.\d+/i)?.[0]))],slowest:records.toSorted((a,b)=>(b.durationMs||0)-(a.durationMs||0)).slice(0,5)});
  const report={label,tour,readyMs,transitionMs,initial:summarize(initial),total:summarize([...requests.values()]),errors,requests:[...requests.values()]};
  assert.equal(errors.length,0,'No browser exceptions');
  assert(report.requests.every(r=>r.status===200),'All panorama asset responses succeed');
  if (tour === 'clubhouse') assert(!report.requests.some(r=>r.url.includes('PANO.00000/')),'Removed panorama is never requested');
  await mkdir('output',{recursive:true});await writeFile(`output/${tour}-loading-${label}.json`,JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,requests:undefined},null,2));
}finally{socket?.close();chrome.kill();}
