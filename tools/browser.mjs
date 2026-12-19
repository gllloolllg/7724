import { chromium } from "playwright";
import assert from "node:assert/strict";
const br = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const url = process.env.TEST_URL || "http://127.0.0.1:3520/";
async function page(name, path) {
  const p = await br.newPage({ hasTouch: true, viewport: { width: 390, height: 800 } });
  p.setDefaultTimeout(13000);
  p.on("pageerror", (e) => console.log(name, e.stack.slice(0, 400)));
  p.on("console", (e) => {
    if (e.type() === "error" || e.type() === "warning")
      console.log(name, e.text().slice(0, 240));
  });
  await p.route("**/firebase-config.json", route => route.fulfill({ json: {} }));
  await p.goto(url + path);
  await p.fill("#name", name);
  return p;
}
const click = (p, a) => p.click('[data-a="' + a + '"]');
async function doubleTap(p, action) {
  const result = await p.locator(`[data-a="${action}"]:visible`).last().evaluate(button => {
    button.click();
    button.click();
    return [button.disabled, button.textContent];
  });
  assert.equal(result[0], true, action);
  const label = { create: "作成中…", join: "参加中…", start: "開始中…" }[action];
  if (label) assert.equal(result[1], label);
}
try {
  const invalid = await page("再試行", "?emulator#invalid");
  await click(invalid, "join");
  await invalid.waitForSelector('[data-a="join"]:enabled');
  assert.equal(await invalid.inputValue("#name"), "再試行");
  await invalid.close();
  const x = await page("練習", "");
  await click(x, "create");
  await click(x, "start");
  await x.click(".reveal");
  await x.locator("[data-pos]").first().click();
  await click(x, "edit");
  assert.equal(await x.locator("[role=textbox]:focus").count(), 0);
  for (const [side, value] of [["l", "前"], ["r", "後"]]) {
    await x.locator('[data-field="' + side + '"]').tap();
    await x.waitForTimeout(350);
    assert.equal(await x.evaluate(() => document.activeElement.id), side);
    await x.keyboard.insertText(value);
    assert.equal(await x.textContent("#" + side), value);
  }
  await click(x, "save");
  await click(x, "edit");
  assert.equal(await x.textContent("#l"), "前");
  assert.equal(await x.textContent("#r"), "後");
  await click(x, "clearEdit");
  await x.locator('[data-field="r"]').tap();
  await x.keyboard.insertText("再入力");
  assert.equal(await x.textContent("#r"), "再入力");
  await click(x, "cancel");
  console.log("touch editor ok");
  await x.setViewportSize({width:1280,height:800});
  await click(x, "edit");
  await click(x, "clearEdit");
  const ime = await x.context().newCDPSession(x);
  for (const side of ["l","r"]) {
    await x.click('[data-field="' + side + '"]');
    for (const text of ["ｋ","か","かんじ","漢字変換"]) {
      await ime.send("Input.imeSetComposition", {text,selectionStart:text.length,selectionEnd:text.length});
      assert.equal(await x.locator("#"+side).evaluate(el=>el.parentElement.classList.contains("empty")), false);
    }
    await ime.send("Input.insertText", {text:"漢字変換"});
  }
  assert.equal(await x.textContent("#count"), "追加可能：22文字");
  await click(x, "save");
  await click(x, "edit");
  for(const side of ["l","r"]) assert.equal(await x.textContent("#"+side),"漢字変換");
  await click(x,"cancel");
  console.log("IME composition ok");
  await click(x, "ok");
  await x.waitForSelector(".chase");
  await x.waitForSelector(".view-frame");
  console.log("solo ok");
  await x.context().setOffline(true);
  await x.reload();
  await x.waitForSelector("#name");
  console.log("offline ok");
  const a = await page("鬼", "?emulator");
  await doubleTap(a, "create");
  const starts = a.locator("[data-a=start]:visible");
  await a.waitForSelector("summary");
  assert.equal(await starts.count(), 1);
  assert.equal(await a.locator(".lobby-leave").evaluate(el => getComputedStyle(el).marginTop), "30px");
  await a.click("summary");
  assert.equal(await starts.count(), 2);
  assert.equal(await a.locator(".oni-switch").count(), 0);
  await doubleTap(a, "volunteer");
  await a.waitForSelector(".oni-switch");
  await doubleTap(a, "vote");
  await a.waitForSelector(".oni-switch[aria-checked=true]");
  assert.deepEqual(await starts.allTextContents(), ["1人でテスト（鬼）", "1人でテスト（鬼）"]);
  await a.click("summary");
  assert.equal(await starts.count(), 1);
  await a.click("summary");
  console.log("created");
  const b = await page("枝", "?emulator" + new URL(a.url()).hash);
  await doubleTap(b, "join");
  await a.waitForSelector(".roster li:nth-child(2)");
  console.log("joined");
  await b.waitForSelector(".oni-mark");
  await doubleTap(a, "equal");
  await b.waitForSelector(".oni-switch", { state: "detached" });
  assert.equal(await b.locator(".oni-mark").count(), 0);
  await doubleTap(a, "volunteer");
  await doubleTap(a, "vote");
  await b.waitForSelector(".oni-mark");
  await doubleTap(a, "start");
  await Promise.all([a.click(".reveal"), b.click(".reveal")]);
  console.log("started");
  assert.equal(await b.locator("oni-slot").count(), 0);
  assert.equal(await b.locator(".clubs").count(), 0);
  await a.waitForSelector("oni-slot #spin");
  const jackpot = () => a.locator("oni-slot #spin").evaluate(button => {
    const random = Math.random;
    try {
      Math.random = () => 0;
      button.click();
      button.click();
    } finally { Math.random = random; }
  });
  await jackpot();
  await doubleTap(b, "swap");
  await b.waitForSelector('[data-a="swap"]:enabled');
  await b.locator("[data-pos]").first().click();
  await b.waitForSelector('[data-a="release"]');
  await doubleTap(b, "release");
  await b.waitForSelector('[data-a="swap"]:enabled');
  await b.locator("[data-pos]").first().click();
  await b.waitForSelector('[data-a="ok"]');
  await a.waitForSelector("oni-slot #stock.owned");
  assert.equal(await a.innerText("oni-slot #count"), "1");
  await jackpot();
  await doubleTap(b, "ok");
  await a.waitForSelector(".chase");
  await a.waitForSelector(".chase", { state: "detached" });
  await b.waitForSelector(".gain");
  console.log("gain ok");
  const frame = b.locator(".view-frame");
  await frame.waitFor();
  const top = await frame.evaluate(el=>el.offsetTop);
  await a.locator(".reader").evaluate(el=>el.scrollTop=210);
  await b.waitForFunction(y=>document.querySelector(".view-frame")?.offsetTop>y,top);
  await a.locator(".reader").evaluate(el=>el.scrollTop=0);
  await b.waitForFunction(y=>document.querySelector(".view-frame")?.offsetTop===y,top);
  console.log("invited player sees moving frame");
  for (const p of [a,b]) {
    assert.equal(await p.innerText(".capture-count b"), "0/1");
    assert.equal(await p.locator(".caught-mark, header .people").count(), 0);
  }
  for (const p of [a,b]) assert.equal(await p.innerText(".clubs"), "×2");
  await a.locator(".line span").nth(50).click();
  await doubleTap(a, "guess");
  await Promise.all([a.waitForSelector(".shatter"), b.waitForSelector(".shatter")]);
  for (const p of [a,b]) assert.equal(await p.locator(".miss .reaction svg").count(), 1);
  for (const p of [a,b]) assert.equal(await p.innerText(".clubs"), "×1");
  await a.waitForSelector(".impact", {state:"detached"});
  console.log("slot carry and shield ok");
  await a.locator(".line span").first().click();
  await doubleTap(a, "guess");
  await Promise.all([a,b].map(p=>p.waitForSelector(".hit .reaction svg")));
  await a.waitForSelector(".hunter-score");
  await b.waitForSelector(".perfect");
  console.log("result", await a.innerText(".hunter-score"));
  await doubleTap(a, "reset");
  await a.waitForSelector(".roster .total");
  console.log(await a.innerText(".roster"));
  await click(a, "askScores");
  await click(a, "clearScores");
  await a.waitForSelector('[data-a="leave"]:enabled');
  assert.deepEqual(await a.locator(".total").allTextContents(), ["0 pt", "0 pt"]);
  await a.click("summary");
  const practice = a.locator("[data-k=practice]");
  assert.equal(await practice.isChecked(), false);
  await a.locator("[data-k=hide]").press("Home");
  await practice.click();
  await a.waitForSelector('[data-k=hide]:disabled[aria-valuetext="∞"]');
  assert.equal(await a.getAttribute("[data-k=hide]", "aria-valuetext"), "∞");
  assert.deepEqual(await starts.allTextContents(), Array(2).fill("練習モードで開始"));
  await practice.click();
  await a.waitForSelector("[data-k=hide]:enabled");
  assert.equal(await a.getAttribute("[data-k=hide]", "aria-valuetext"), "10秒");
  await click(a, "volunteer");
  await click(b, "vote");
  await a.waitForSelector(".oni-mark");
  const kids = a.locator("[data-k=kids]");
  assert.equal(await kids.isChecked(), false);
  await kids.click();
  await practice.click();
  await b.waitForSelector(".practice-info");
  assert.equal(await kids.isChecked(), true);
  await starts.last().click();
  await Promise.all([a.click(".reveal"), b.click(".reveal")]);
  await a.waitForSelector("oni-slot");
  await b.waitForSelector(".kids-note");
  await b.locator("[data-pos]").first().click();
  await click(b, "ok");
  await a.waitForSelector(".chase");
  await a.waitForSelector(".chase", {state:"detached"});
  await a.locator(".line span").first().click();
  await click(a, "guess");
  await a.waitForSelector(".hunter-score");
  assert.match(await a.innerText(".hunter-score"), /150 pt/);
  await click(a, "reset");
  await a.waitForSelector(".roster .total");
  assert.deepEqual(await a.locator(".total").allTextContents(), ["0 pt", "0 pt"]);
  assert.equal(await practice.isChecked(), false);
  assert.equal(await kids.isChecked(), false);
  console.log("practice + kids ok");
  await b.reload();
  await b.waitForSelector(".roster");
  console.log("reconnect ok");
  await doubleTap(a, "leave");
  await b.waitForSelector("[data-a=start]");
  console.log("host transferred");
} finally {
  await br.close();
}
