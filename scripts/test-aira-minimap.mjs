import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const output = await mkdtemp(path.join(tmpdir(), 'aira-minimap-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${output}`, '--enable-unsafe-swiftshader', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i=0;i<50;i++) { try {port=(await readFile(path.join(output,'DevToolsActivePort'),'utf8')).split('\n')[0];break;} catch {await sleep(200);} }
  const targets=await(await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  let id=0;const pending=new Map(), errors=[];
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const request=++id;const timer=setTimeout(()=>reject(new Error(method)),60000);pending.set(request,m=>{clearTimeout(timer);if(m.error)reject(new Error(JSON.stringify(m.error)));else resolve(m.result);});socket.send(JSON.stringify({id:request,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const wait=async(expression,label)=>{for(let i=0;i<160;i++){if(await evaluate(expression))return;await sleep(500);}throw new Error(`Timeout ${label}: ${errors}`);};
  const screenshot=async name=>writeFile(path.join(output,name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await send('Runtime.enable');await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://localhost:3000/exterior-walkthrough'});
  await wait(`!!document.querySelector('[data-exterior-navigation-ready="true"]') && !document.querySelector('[data-aira-exterior-preloader]')`,'initial pano');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[aria-label="Open amenities menu"]')).display`),'none');
  await screenshot('desktop-compact');
  await evaluate(`document.querySelector('[data-aira-exterior-minimap]').click()`);
  await wait(`document.querySelector('dialog[open] img')?.naturalWidth>0`,'site image');
  assert.equal(await evaluate(`document.querySelectorAll('[data-aira-map-poi]').length`),9);
  await screenshot('desktop-expanded');
  await evaluate(`document.querySelector('[data-aira-map-poi="court"]').click()`);
  await wait(`!document.querySelector('dialog[open]') && document.querySelector('[data-exterior-pano-devtool]').innerText.includes('exterior panos.00010')`,'court navigation');
  await screenshot('court-arrival');
  assert.equal(await evaluate(`document.querySelector('[data-current-exterior-location] h2').textContent`), 'Multipurpose court');
  await evaluate(`document.querySelector('[data-aira-exterior-minimap]').click()`);
  assert.equal(await evaluate(`parseFloat(document.querySelector('[data-aira-map-player]').style.left)`), 985 / 1600 * 100);
  await screenshot('court-map-position');
  await evaluate(`document.querySelector('[aria-label="Close exterior site map"]').click()`);
  await wait(`document.querySelector('[data-flythrough-phase]').dataset.flythroughPhase==='idle'`, 'court settled');
  await evaluate(`document.querySelector('[data-aira-exterior-minimap]').click()`);
  await evaluate(`document.querySelector('[data-aira-map-poi="pergola"]').click()`);
  await wait(`!document.querySelector('dialog[open]') && document.querySelector('[data-exterior-pano-devtool]').innerText.includes('exterior panos.00007') && document.querySelector('[data-flythrough-phase]').dataset.flythroughPhase==='idle'`, 'pergola navigation');
  const pergolaView = await evaluate(`(() => {
    const element = document.querySelector('[data-exterior-navigation-ready]');
    let fiber = element[Object.keys(element).find(key => key.startsWith('__reactFiber'))];
    for (; fiber; fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const viewer = hook.memoizedState?.current;
        if (viewer?.renderer && viewer?.getPosition) {
          viewer.getPlugin('autorotate').stop();
          const { yaw, pitch } = viewer.getPosition();
          return { yaw: ((yaw * 180 / Math.PI + 180) % 360 + 360) % 360 - 180, pitch: pitch * 180 / Math.PI };
        }
      }
    }
    throw new Error('Panorama viewer not found');
  })()`);
  assert(Math.abs(pergolaView.yaw - (-38.2052)) < 0.01, `Pergola yaw: ${pergolaView.yaw}`);
  assert(Math.abs(pergolaView.pitch - (-6.4155)) < 0.01, `Pergola pitch: ${pergolaView.pitch}`);
  await screenshot('pergola-starting-view');
  await evaluate(`document.querySelector('[data-pano-node="Exterior_PANO_Spline_F0015"]').click()`);
  await wait(`document.querySelector('[data-exterior-pano-devtool]').innerText.includes('exterior panos.00015') && document.querySelector('[data-flythrough-phase]').dataset.flythroughPhase==='idle'`, 'pano 16');
  assert.equal(await evaluate(`document.querySelector('[data-current-exterior-location] h2').textContent`), 'Clubhouse walkway');
  assert.equal(await evaluate(`document.querySelector('[data-current-exterior-location]').innerText.includes('garden villa landscape')`), false);
  await screenshot('pano-16-location');
  await evaluate(`document.querySelector('[data-aira-exterior-minimap]').click()`);
  assert.equal(await evaluate(`parseFloat(document.querySelector('[data-aira-map-player]').style.left)`), 926 / 1600 * 100);
  await screenshot('pano-16-map-position');
  await evaluate(`document.querySelector('[aria-label="Close exterior site map"]').click()`);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await screenshot('mobile-compact');
  await evaluate(`document.querySelector('[data-aira-exterior-minimap]').click()`);
  await screenshot('mobile-expanded');
  assert(await evaluate(`(()=>{const r=document.querySelector('dialog[open]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height<=innerHeight;})()`));
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await wait(`!document.querySelector('dialog[open]')`,'keyboard close');
  await send('Page.navigate',{url:'http://localhost:3000/clubhouse-walkthrough'});
  await wait(`!!document.querySelector('[data-exterior-navigation-ready="true"]')`,'clubhouse ready');
  assert.equal(await evaluate(`!!document.querySelector('[data-aira-exterior-minimap]')`),false);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',screenshots:output}));
} finally {socket?.close();chrome.kill();}
