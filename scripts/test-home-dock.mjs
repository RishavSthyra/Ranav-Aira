import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Regression test for the shared, always-visible visitor navigation.
const output = await mkdtemp(path.join(tmpdir(), 'aira-site-nav-'));
const layoutOnly = process.argv.includes('--layout-only');
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--remote-debugging-port=0',
  `--user-data-dir=${output}`, '--enable-unsafe-swiftshader', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 50; i++) {
    try { port = (await readFile(path.join(output, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(200); }
  }
  assert(port, 'Chrome started');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 30000);
    pending.set(requestId, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', {expression, returnByValue:true, awaitPromise:true});
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Evaluation failed');
    return result.result.value;
  };
  const waitFor = async (expression, label) => {
    for (let i=0; i<120; i++) {
      if (await evaluate(expression)) return;
      await sleep(500);
    }
    throw new Error(`Timed out: ${label}`);
  };
  const screenshot = async name => writeFile(path.join(output, `${name}.png`), Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const expected = [
    ['Home','/'], ['Overview','/project-overview'], ['Location','/area-map'],
    ['Amenities','/amenities'], ['Master Plan','/master-plan'], ['Walkthrough','/exterior-walkthrough'],
  ];
  const visible = `(() => {
    const nav=document.querySelector('#site-navigation');
    if(!nav || nav.inert || nav.getAttribute('aria-hidden')==='true') return false;
    const r=nav.getBoundingClientRect(); const s=getComputedStyle(nav);
    return r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && s.visibility==='visible' && s.opacity==='1';
  })()`;
  const checkSharedNav = async label => {
    assert.equal(await evaluate(`document.querySelectorAll('#site-navigation').length`),1,`${label}: exactly one shared navigation`);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-nav-links] a')).filter(a=>${JSON.stringify(expected.map(item=>item[1]))}.includes(a.getAttribute('href'))).map(a=>[a.getAttribute('aria-label'),a.getAttribute('href')])`),expected);
    assert.equal(await evaluate(`document.querySelector('#site-navigation [aria-current="page"]')?.getAttribute('aria-label')`),label);
    assert.equal(await evaluate(`document.querySelector('button[aria-label="Show navigation"], #site-navigation a[aria-label="Filters"], [data-dock-open]')`),null,'No reveal button, hide state, or Filters item');
    assert(await evaluate(visible),`${label}: visible`);
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://localhost:3000/exterior-walkthrough'});
  await waitFor(`!!document.querySelector('[data-aira-exterior-preloader]') && !!document.querySelector('#site-navigation') && getComputedStyle(document.querySelector('#site-navigation')).visibility==='hidden'`,'exterior pano preloader');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#site-navigation')).visibility`),'hidden','Top navigation is hidden during pano preload');
  await screenshot('exterior-preloader');
  await waitFor(visible,'exterior ready navigation');
  assert.equal(await evaluate(`!!document.querySelector('[data-aira-exterior-preloader]')`),false,'Navigation returns only after the preloader exit finishes');
  await checkSharedNav('Walkthrough');
  const originalTopStyle=await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('[data-top-navigation]'));return {background:s.backgroundImage,border:s.borderTopColor,blur:s.backdropFilter};})()`);
  await send('Page.navigate',{url:'http://localhost:3000/'});
  await waitFor(`!!document.querySelector('main[aria-hidden="false"]') && !!document.querySelector('#site-navigation')`,'home intro');
  await checkSharedNav('Home');
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:700,y:100});
  await sleep(2500);
  assert(await evaluate(visible),'Navigation stays visible after idle timeout');
  for(const [width,height] of [[1366,768],[1024,600],[1024,450],[1920,1080],[390,844],[320,640]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<=760});
    await sleep(700);
    const layout=await evaluate(`(() => {
      const nav=document.querySelector('#site-navigation'); const r=nav.getBoundingClientRect();
      return {width:r.width,height:r.height,top:r.top,bottom:r.bottom,overflow:document.documentElement.scrollWidth>innerWidth,
        icon:getComputedStyle(nav.querySelector('a[aria-label="Location"] svg')).width,
        linksFit:[...nav.querySelectorAll('a')].every(a=>{const b=a.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right+1}),
        columns:getComputedStyle(nav.querySelector('[data-nav-links]')).gridTemplateColumns.split(' ').length};
    })()`);
    assert(await evaluate(visible),'Navigation fits viewport');
    assert(!layout.overflow&&layout.linksFit&&layout.columns===(width>760?1:6),'All six links fit without horizontal scrolling');
    assert(Math.abs(parseFloat(layout.icon)-(width>760?17:16))<0.05,'Smaller desktop icons; mobile size unchanged');
    if(width>760) {
      assert(Math.abs(layout.width-52)<0.05,'Compact 52px rail width');
      assert(Math.abs(layout.height-Math.min(336,height-64))<0.05,'Reference capsule proportions adapt to short screens');
      assert(await evaluate(`(()=>{const main=document.querySelector('[data-nav-glass="main"]').getBoundingClientRect();const star=document.querySelector('[data-nav-glass="star"]').getBoundingClientRect();return Math.abs(main.top-star.bottom-10)<0.1;})()`),'Star medallion has a distinct 10px gap above the main capsule');
      assert(Math.abs((layout.top+layout.bottom)/2-height/2)<2,'Compact rail remains centered');
      assert(await evaluate(`[...document.querySelectorAll('#site-navigation [data-nav-links] a')].every(a=>{const r=a.getBoundingClientRect();return r.width>=24&&r.height>=24;})`),'Navigation targets remain usable');
      assert(await evaluate(`(() => {
        const star=document.querySelector('[data-nav-glass="star"]').getBoundingClientRect();
        const main=document.querySelector('[data-nav-glass="main"]').getBoundingClientRect();
        return document.querySelectorAll('[data-nav-glass]').length===2 && star.width===star.height && star.bottom<main.top
          && [...document.querySelectorAll('#site-navigation a')].slice(1).every(a=>{const r=a.getBoundingClientRect();return r.top>=main.top && r.bottom<=main.bottom+1 && r.height<=51;})
          && !document.querySelector('[data-nav-glass="bottom"], [aria-label="Show navigation labels"]');
      })()`),'Circular star above a compact five-link pill, without an extra footer');
      const positions=await evaluate(`(()=>{
        const rail=document.querySelector('[data-nav-glass="main"]').getBoundingClientRect();
        return [...document.querySelectorAll('#site-navigation a')].slice(1).map(a=>{const r=a.getBoundingClientRect();return ((r.top+r.bottom)/2-rail.top)/rail.height;});
      })()`);
      [0.122,0.293,0.467,0.656,0.844].forEach((position,i)=>assert(Math.abs(positions[i]-position)<0.001,'Icon centres match measured reference end spacing'));
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#site-navigation a[aria-current="page"]'),'::before').borderRadius`),'50%','Active item uses a circular highlight');
    }
    await screenshot(`nav-${width}`);
  }
  await evaluate(`document.querySelector('#site-navigation a:last-child').focus()`);
  assert.equal(await evaluate(`document.activeElement.getAttribute('aria-label')`),'Walkthrough','Links remain keyboard accessible');
  await evaluate(`document.activeElement.blur()`);
  await sleep(1800);
  assert(await evaluate(visible),'Blur does not hide navigation');
  await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await sleep(250); // Let the mobile-to-desktop icon colour transition settle.
  assert(await evaluate(`document.querySelector('#site-navigation a[aria-label="Home"] svg').hasAttribute('data-animated-nav-icon')`),'Home uses the animated navigation icon');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#site-navigation a[aria-label="Location"]')).color`),'rgb(255, 255, 255)','White navigation icons on light beige glass');
  for(const [label,route] of (layoutOnly ? expected.filter(([,route])=>route==='/master-plan') : expected.slice(1))) {
    await evaluate(`document.querySelector('#site-navigation a[href="${route}"]').click()`);
    await waitFor(`location.pathname==='${route}' && document.querySelector('#site-navigation [aria-current="page"]')?.getAttribute('aria-label')==='${label}'`,route);
    await sleep(2000);
    if(label==='Walkthrough') await waitFor(visible,'exterior ready after client navigation');
    await checkSharedNav(label);
    if(label==='Overview' || label==='Walkthrough') {
      assert.equal(await evaluate(`document.querySelector('[data-site-navigation]')`),null,'No sidebar on overview or exterior');
      const topStyle=await evaluate(`(() => {
        const top=document.querySelector('[data-top-navigation]');
        const style=getComputedStyle(top);
        const contact=top.querySelector('a[aria-label="Contact Us"]');
        return {background:style.backgroundImage,
          border:style.borderTopColor,
          blur:style.backdropFilter,
          icon:getComputedStyle(contact.querySelector('svg')).color,
          phone:contact.getAttribute('href'),brochure:top.querySelector('a[aria-label="Brochure"]').getAttribute('href')};
      })()`);
      assert.equal(topStyle.background,originalTopStyle.background,'Separate top navigation is unchanged');
      assert.equal(topStyle.border,originalTopStyle.border,'Top utility bar retains its border');
      assert.equal(topStyle.blur,originalTopStyle.blur,'Top utility bar retains its frosted finish');
      assert.equal(topStyle.icon,'rgb(247, 250, 244)','Bright sidebar-white icons');
      assert.equal(topStyle.phone,'tel:+91-808 800 4411');
      assert.equal(topStyle.brochure,'/TULA-Whispers-of-Trees-Brochure.pdf');
      for(const width of [1366,1024,390,320]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:width<=760});
        await sleep(500);
        await checkSharedNav(label);
        assert(await evaluate(`(()=>{const nav=document.querySelector('#site-navigation');const r=nav.getBoundingClientRect();return r.top<110 && r.height<70 && [...nav.querySelectorAll('a')].every(a=>{const b=a.getBoundingClientRect();return b.left>=r.left && b.right<=r.right+1;});})()`),'All six destinations and both utilities fit in the top bar');
        await screenshot(`top-${label}-${width}`);
      }
      await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
    } else {
      assert(await evaluate(`!!document.querySelector('[data-site-navigation]')`),'Other pages retain the sidebar');
    }
    await screenshot(`route-${label.replaceAll(' ','-')}`);
    console.log('PASS route:',route);
  }
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#site-navigation')).transitionDuration`),'0s');
  // Verify shared navigation also mounts on a direct page entry, not just from Home.
  if (!layoutOnly) {
    await send('Page.navigate',{url:'http://localhost:3000/area-map'});
    await waitFor(`!!document.querySelector('#site-navigation [aria-current="page"]')`,'direct map entry');
    await checkSharedNav('Location');
  }
  // Existing tour/hero resource loaders can abort when navigating away.
  assert.deepEqual(errors.filter(error=>!error.startsWith('AbortError:')),[],'No uncaught runtime errors');
  console.log(layoutOnly ? 'PASS: crystal layout, all six destinations, active Master Plan circle, idle/focus persistence, six viewport sizes, reduced motion. Screenshots:' : 'PASS: persistent shared nav, all six routes, client transitions and direct entry, idle/focus persistence, six viewport sizes, reduced motion. Screenshots:',output);
} finally {
  socket?.close();
  chrome.kill();
}
