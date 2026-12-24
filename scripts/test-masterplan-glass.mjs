import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const output = await mkdtemp(path.join(tmpdir(), 'aira-masterplan-glass-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--remote-debugging-port=0',
  `--user-data-dir=${output}`, '--enable-unsafe-swiftshader', 'about:blank',
], {windowsHide:true,stdio:'ignore'});
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
let socket;
try {
  let port;
  for (let i=0;i<60;i++) {
    try {port = (await readFile(path.join(output,'DevToolsActivePort'),'utf8')).split('\n')[0]; break;}
    catch {await sleep(200);}
  }
  assert(port);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  let id=0;
  const pending=new Map();
  const errors=[];
  socket.addEventListener('message',event=>{
    const m=JSON.parse(event.data);
    if (m.id) {pending.get(m.id)?.(m); pending.delete(m.id);}
    if (m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const requestId=++id;
    const timer=setTimeout(()=>reject(new Error('Timeout '+method)),120000);
    pending.set(requestId,m=>{clearTimeout(timer); if(m.error)reject(new Error(JSON.stringify(m.error)));else resolve(m.result);});
    socket.send(JSON.stringify({id:requestId,method,params}));
  });
  const evaluate=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const waitFor=async (expression,label)=>{
    for(let i=0;i<180;i++){if(await evaluate(expression))return;await sleep(500);}
    throw new Error(label+'\n'+await evaluate('document.body.innerText.slice(-1800)'));
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://localhost:3000/master-plan'});
  const filter = `Array.from(document.querySelectorAll('section[aria-label="Residence filters"]')).find(e=>e.getBoundingClientRect().width>0)`;
  const results = `Array.from(document.querySelectorAll('section[aria-label="Matching flats"]')).find(e=>e.getBoundingClientRect().width>0)`;
  await waitFor(`!!(${filter})`,'Visible filter pane');
  await sleep(2500);
  for(const [width,height] of [[1440,1000],[2560,1440],[390,844]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
    await sleep(900);
    await waitFor(`!!(${filter})`,'Responsive filter pane');
    await writeFile(path.join(output,`initial-${width}.png`),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    assert(await evaluate(`(()=>{
      const pane=${filter}; const list=${results};
      const style=getComputedStyle(pane.querySelector('[data-filter-glass] > div')); const rect=pane.getBoundingClientRect();
      return style.backdropFilter.includes('32px') && getComputedStyle(pane).color==='rgb(255, 255, 255)'
        && pane.querySelector('[data-filter-glass] > svg:last-child path').getAttribute('d')===list.querySelector('[data-filter-glass] > svg:last-child path').getAttribute('d')
        && getComputedStyle(list.querySelector('[data-filter-glass] > div')).backgroundImage===style.backgroundImage
        && style.clipPath.startsWith('url(')
        && getComputedStyle(pane.querySelector('[data-filter-glass] > svg:last-child')).display==='none'
        && getComputedStyle(list.querySelector('[data-filter-glass] > svg:last-child')).display==='none'
        && !pane.querySelector('[data-filter-glass] > span')
        && !list.querySelector('[data-filter-glass] > span')
        && rect.left>=-1 && rect.right<=innerWidth+1
        && document.documentElement.scrollWidth<=innerWidth;
    })()`),'Matching frosted panes, readable text, no horizontal overflow');
    assert(await evaluate(`(()=>{
      const pane=${filter}; const glass=pane.querySelector('[data-filter-glass] > div');
      const feather=getComputedStyle(glass,'::after');
      return feather.backgroundImage.includes('Elegant%20ice-blue%20feather%20overlay.avif')
        && parseFloat(feather.width)<pane.clientWidth
        && parseFloat(feather.height)<pane.clientHeight
        && feather.backgroundSize==='contain'
        && parseFloat(feather.opacity)<=0.2 && feather.pointerEvents==='none';
    })()`),'Complete background feather fits within the filter panel');
    await evaluate(`(${filter}).querySelector('fieldset input[value="All"]').click()`);
    await waitFor(`(${results}).innerText.includes('units')`,'Bedroom filter updates results');
    await waitFor(`(()=>{
      const pane=${filter};
      return [...pane.querySelectorAll('fieldset label')].every(e=>getComputedStyle(e).backgroundImage==='none')
        && getComputedStyle(pane.querySelector('label[data-active="true"]')).backgroundColor==='rgb(244, 236, 223)';
    })()`,'Flat cream selected buttons with no control gradients');
    assert(await evaluate(`(()=>{
      const scroller=(${results}).querySelector('[data-scroll-area="results"]');
      const style=getComputedStyle(scroller);
      scroller.scrollTo({top:80,behavior:'instant'});
      const scrolls=scroller.scrollTop>0;
      scroller.scrollTo({top:0,behavior:'instant'});
      return style.scrollbarWidth==='none' && style.overflowY==='auto'
        && style.paddingRight==='0px' && scroller.offsetWidth===scroller.clientWidth && scrolls;
    })()`),'Flats scroll without a visible scrollbar or reserved scrollbar space');
    assert(await evaluate(`(()=>{
      const pane=${results}; const scroller=pane.querySelector('[data-scroll-area="results"]');
      return pane.getBoundingClientRect().bottom-scroller.getBoundingClientRect().bottom<=10
        && getComputedStyle(pane.querySelector('[data-results-content]')).clipPath.startsWith('url(');
    })()`),'Flats list extends to the bottom without an empty footer and stays inside the rounded panel');
    assert(await evaluate(`(()=>{
      const pane=${results};
      const outline=pane.querySelector('[data-filter-glass] > svg:last-child path').getAttribute('d');
      const list=pane.querySelector('[data-scroll-area="results"] > div');
      return outline.includes('V .935 Q .995 .995 .94 .995 H .06')
        && !outline.includes(' L ')
        && (!list || parseFloat(getComputedStyle(list).paddingBottom)<=12);
    })()`),'Matching flats has a level bottom edge with no slanted-edge spacer');
    await evaluate(`(${filter}).querySelector('summary').click()`);
    assert(await evaluate(`!!(${filter}).querySelector('details[open]')`),'More filters expands');
    await evaluate(`(${filter}).querySelector('summary').click()`);
    await writeFile(path.join(output,`glass-${width}.png`),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await evaluate(`(${filter}).querySelector('button[aria-label="Clear all filters"]').click()`);
  }
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
  assert(await evaluate(`getComputedStyle((${filter}).querySelector('[data-filter-glass] > div')).backdropFilter==='none'`),'Reduced transparency fallback');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',screenshots:output,errors},null,2));
} finally {socket?.close();chrome.kill();}
