import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const output = await mkdtemp(path.join(tmpdir(), "tula-dimensions-browser-"));
const origin = process.env.TEST_ORIGIN || "http://localhost:3000";
const browser = await chromium.launch({headless:true, executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe", args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const page = await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultNavigationTimeout(120000);
page.setDefaultTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const cases = [
  ["A","01","1","A_101","Master Bedroom",17,450],
  ["A","02","1","A_102","Kitchen",14,-450],
  ["B","01","11","B_301","Study / Home Office",10,-450],
  ["C","01","3","C_301","Study / Home Office",11,-450],
  ["C","05","1","C_105","Kitchen",13,-450],
  ["D","05","1","D_105","Bedroom",9,-450],
  ["D","04","1","D_104","Master Bedroom",17,-450],
];
try {
  console.log("Screenshots: " + output);
  for (const [tower,flat,floor,prefix,room,targetIndex,wheel] of cases) {
    const url = new URL("/walkthrough", origin);
    for (const [k,v] of Object.entries({tower:`Tower ${tower}`,flatNumber:flat,floorLabel:floor,mode:"bare-shell"})) url.searchParams.set(k,v);
    await page.goto(url.toString(), {waitUntil:"domcontentloaded"});
    const show = page.getByRole("button",{name:"Show Dimensions",exact:true}).filter({visible:true});
    await show.waitFor({timeout:90000});
    assert.equal(await page.locator("[data-dimension-tone=ink]").count(),0);
    await show.click();
    await page.locator("[data-dimension-tone=ink]").waitFor({state:"attached",timeout:90000});
    assert.equal(await page.locator("[data-dimension-tone=ink] .interior-dimension-marker__title").textContent(),"Foyer");
    assert.equal(await page.locator("[data-dimension-tone=ink] .interior-dimension-marker__title").evaluate(el=>getComputedStyle(el).color),"rgb(32, 52, 44)");
    await page.mouse.move(550,450); await page.mouse.wheel(wheel,0); await page.waitForTimeout(1800);
    await page.screenshot({path:path.join(output,`${prefix}-foyer.png`)});
    const hide = page.getByRole("button",{name:"Hide Dimensions",exact:true}).filter({visible:true});
    assert.equal(await hide.getAttribute("aria-pressed"),"true");
    await hide.click();
    await page.waitForFunction(()=>!document.querySelector("[data-dimension-tone=ink]"));
    await show.click();
    const points = page.locator("[data-interior-minimap]:visible [data-pano-node]");
    await points.nth(targetIndex).click();
    await page.waitForFunction(expected=>document.querySelector("[data-dimension-tone=ink] .interior-dimension-marker__title")?.textContent===expected,room,{timeout:90000});
    await page.waitForFunction(()=>{const point=document.querySelector("[data-interior-minimap] [data-pano-node]");return point && !point.disabled;},null,{timeout:90000});
    await page.mouse.wheel(140,0);await page.waitForTimeout(750);
    await page.screenshot({path:path.join(output,`${prefix}-room.png`)});
    await points.nth(1).click();
    await page.waitForFunction(()=>!document.querySelector("[data-dimension-tone=ink]"),null,{timeout:90000});
    console.log(`PASS ${tower}-${floor}${flat}: foyer, dark wall text, toggle, ${room}, unlabelled doorway`);
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin+"/walkthrough?tower=Tower+A&flatNumber=01&floorLabel=1&mode=bare-shell", {waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Show Dimensions",exact:true}).filter({visible:true}).click();
  await page.locator("[data-dimension-tone=ink]").waitFor({state:"attached",timeout:90000});
  await page.mouse.move(180,460);await page.mouse.wheel(450,0);await page.waitForTimeout(1800);
  await page.screenshot({path:path.join(output,"A101-mobile.png")});
  assert(await page.getByRole("button",{name:"Hide Dimensions",exact:true}).filter({visible:true}).isVisible());
  console.log("PASS mobile dimension toggle");
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
