import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 });
const page = await context.newPage();
const pageErrors = [];
const baseURL = process.env.ARISE_BASE_URL || "http://127.0.0.1:8765";
page.on("pageerror", error => pageErrors.push(error.stack || error.message));

try {
  await page.goto(`${baseURL}/index.html`, { waitUntil: "networkidle" });
  await page.waitForSelector("#lock.on", { timeout: 10000 });

  // First-run account creation and encryption/session persistence.
  await page.locator("#an").fill("QA Hunter");
  await page.locator("#upw").fill("HunterTest123!");
  await page.locator("#upw2").fill("HunterTest123!");
  await page.locator("#unl").click();
  await page.waitForFunction(() => !document.querySelector("#lock").classList.contains("on"), null, { timeout: 15000 });
  assert.equal(await page.locator("#hname").textContent(), "QA Hunter");

  // Midnight countdown should initialise automatically without pressing Start.
  await page.waitForFunction(() => /AUTO ACTIVE/.test(document.querySelector("#dayTimerStatus").textContent), null, { timeout: 5000 });
  const timerText = await page.locator("#dayTimerDisplay").textContent();
  assert.ok(timerText.split(":").length === 3 && timerText.split(":").every(part => /^[0-9]{2}$/.test(part)));

  // Start and persist the 100-day plan.
  await page.locator('#nav button[data-tab="home"]').click();
  await page.locator("#t100Start").click();
  await page.waitForFunction(() => /day 1 of 100/i.test(document.querySelector("#t100Progress").textContent));
  assert.equal(await page.locator("#t100Start").isDisabled(), true);

  // Trading journal storage, account-risk math, manual note and discipline checklist.
  await page.locator('#nav button[data-tab="journal"]').click();
  await page.waitForFunction(() => window.ARISE_JOURNAL_READY === true, null, { timeout: 15000 });
  await page.locator("#jaBalance").fill("5000");
  await page.locator("#jaEquity").fill("5000");
  await page.locator("#jaRisk").fill("0.5");
  await page.locator("#jaRisk").dispatchEvent("input");
  await page.waitForFunction(() => document.querySelector("#jaRiskAmt").value === "25.00");

  // Save a complete trade with a screenshot, inspect the calendar, then export/import backup.
  await page.locator("#jtPair").fill("EURUSD");
  await page.locator("#jtPL").fill("25");
  await page.locator("#jtShots").setInputFiles({
    name: "chart.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=", "base64")
  });
  const tradeDay = (await page.locator("#jtDate").inputValue()).slice(0, 10);
  await page.locator("#jtSave").click();
  await page.waitForFunction(() => document.querySelector("#jtHistory").textContent.includes("EURUSD") || document.querySelector("#jtFormMsg").textContent.length > 0, null, { timeout: 15000 });
  assert.ok(await page.locator("#jtHistory").textContent().then(t => t.includes("EURUSD")), "Trade did not appear in history: " + await page.locator("#jtFormMsg").textContent());
  // TradeFXBook-inspired dashboard chart, analytics range, filtering and detailed review.
  await page.waitForSelector("#jxChart svg");
  assert.match(await page.locator("#jxChart svg").getAttribute("aria-label"), /Estimated equity curve/);
  await page.locator('[data-chart-mode="drawdown"]').click();
  assert.match(await page.locator("#jxChart svg").getAttribute("aria-label"), /Drawdown/);
  await page.locator('[data-chart-mode="equity"]').click();
  await page.locator("#jxRange").selectOption("7");
  assert.equal(await page.locator("#jxTrades").textContent(), "1");
  await page.locator("#jtSort").selectOption("profit");
  await page.locator("#jtSessionFilter").selectOption("Asian");
  await page.locator("#jtFilter").fill("EURUSD");
  assert.match(await page.locator("#jtCount").textContent(), /1 of 1/);
  await page.locator("#jtHistory details summary").click();
  assert.ok(await page.locator("#jtHistory").textContent().then(t => t.includes("Pre-trade thesis")));
  const csvReady = page.waitForEvent("download");
  await page.locator("#jtCsv").click();
  const csvDownload = await csvReady;
  assert.equal(csvDownload.suggestedFilename(), "arise-trades.csv");
  await page.locator("#jtFilter").fill("");
  await page.locator("#jtSessionFilter").selectOption("all");
  await page.locator("#jtSort").selectOption("newest");
  await page.waitForFunction(() => document.querySelectorAll("#jtHistory img").length === 1, null, { timeout: 10000 });
  assert.equal(await page.locator("#jmTrades").textContent(), "1");
  await page.locator('#jxCalendar [data-jday="' + tradeDay + '"]').click();
  await page.waitForFunction(() => document.querySelector("#jxDayDetail").textContent.includes("EURUSD"));

  const downloadReady = page.waitForEvent("download");
  await page.locator("#jtExport").click();
  const backupDownload = await downloadReady;
  const backupBuffer = await readFile(await backupDownload.path());
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#jtImport").setInputFiles({
    name: "arise-journal-backup.json",
    mimeType: "application/json",
    buffer: backupBuffer
  });
  await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("Journal backup imported"), null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll("#jtHistory img").length === 1);

  await page.locator("#jmTitle").fill("Automated smoke test");
  await page.locator("#jmBody").fill("Checking manual journal persistence and rendering.");
  await page.locator("#jmSave").click();
  await page.waitForFunction(() => document.querySelector("#jmHistory").textContent.includes("Automated smoke test"), null, { timeout: 10000 });

  const checks = page.locator('#jdChecklist input[type="checkbox"]');
  assert.ok(await checks.count() >= 4);
  await checks.first().check();
  await page.locator("#jdCommit").click();
  await page.waitForFunction(() => document.querySelector("#jdCommitStatus").textContent.includes("1/"));

  // Pause the daily timer, reload, and verify both timer and 100-day state rebind to decrypted data.
  await page.locator('#nav button[data-tab="train"]').click();
  await page.locator("#dayTimerPause").click();
  await page.waitForFunction(() => document.querySelector("#dayTimerStatus").textContent.includes("PAUSED"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector("#lock").classList.contains("on"), null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector("#dayTimerStatus").textContent.includes("PAUSED"), null, { timeout: 10000 });
  await page.waitForFunction(() => /day 1 of 100/i.test(document.querySelector("#t100Progress").textContent), null, { timeout: 10000 });
  await page.locator('#nav button[data-tab="train"]').click();
  await page.locator("#dayTimerStart").click();
  await page.waitForFunction(() => document.querySelector("#dayTimerStatus").textContent.includes("AUTO ACTIVE"));

  // Completion must not stop the daily tick; force a completion then a new-day rollover.
  await page.evaluate(() => {
    window.S.dayTimer.end = Date.now() - 1000;
    window.S.dayTimer.running = true;
    window.S.dayTimer.alerted = false;
  });
  await page.waitForFunction(() => document.querySelector("#dayTimerStatus").textContent.includes("DAY COMPLETE"), null, { timeout: 5000 });
  await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    window.S.dayTimer.dayKey = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  });
  await page.waitForFunction(() => document.querySelector("#dayTimerStatus").textContent.includes("AUTO ACTIVE"), null, { timeout: 5000 });

  // Sign out must remove the remembered key; the next launch requires the password.
  await page.locator('#nav button[data-tab="me"]').click();
  await page.locator("#lout").click();
  await page.waitForFunction(() => document.querySelector("#lock").classList.contains("on"), null, { timeout: 10000 });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector("#lock").classList.contains("on"), null, { timeout: 10000 });
  await page.locator("#upw").fill("HunterTest123!");
  await page.locator("#unl").click();
  await page.waitForFunction(() => !document.querySelector("#lock").classList.contains("on"), null, { timeout: 15000 });

  // Erase all data must clear the fitness state and every IndexedDB journal/discipline store.
  await page.locator('#nav button[data-tab="me"]').click();
  await page.locator("#pwx").click();
  await page.locator("#pwx").click();
  await page.waitForFunction(() => document.querySelector("#lock").classList.contains("on"), null, { timeout: 15000 });
  const cleared = await page.evaluate(async () => {
    function counts(name) {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const names = Array.from(db.objectStoreNames);
          if (!names.length) { db.close(); resolve({}); return; }
          const tx = db.transaction(names, "readonly");
          const result = {};
          names.forEach(storeName => {
            const q = tx.objectStore(storeName).count();
            q.onsuccess = () => { result[storeName] = q.result; };
          });
          tx.oncomplete = () => { db.close(); resolve(result); };
          tx.onerror = () => reject(tx.error);
        };
      });
    }
    return {
      journal: await counts("arise-trading-journal"),
      discipline: await counts("arise-elite-discipline"),
      session: await counts("arise-auth-session"),
      local: { state: localStorage.getItem("arise-v1"), admin: localStorage.getItem("arise-admin") }
    };
  });
  assert.deepEqual(cleared.journal, { trades: 0, shots: 0, settings: 0, notes: 0 });
  assert.deepEqual(cleared.discipline, { events: 0, reviews: 0 });
  assert.equal(cleared.session.keys, 0);
  assert.deepEqual(cleared.local, { state: null, admin: null });

  if (pageErrors.length) throw new Error("Browser runtime errors:\\n" + pageErrors.join("\\n"));
  console.log("PASS: account setup, encrypted restore, timer completion and midnight rollover, 100-day persistence, sign-out, complete data erasure, trade save, screenshot storage, calendar, backup export/import, manual notes, risk math and discipline checklist.");
} finally {
  await browser.close();
}
