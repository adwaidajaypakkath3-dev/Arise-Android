import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 });
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.stack || error.message));

try {
  await page.goto("http://127.0.0.1:8000/index.html", { waitUntil: "networkidle" });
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
  await page.waitForFunction(() => document.querySelector("#t100Progress").textContent.includes("Day 1 of 100"));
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

  // Reload verifies the remembered CryptoKey can restore the encrypted session.
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.querySelector("#lock").classList.contains("on"), null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector("#dayTimerStatus").textContent.includes("AUTO ACTIVE"), null, { timeout: 5000 });

  if (pageErrors.length) throw new Error("Browser runtime errors:\\n" + pageErrors.join("\\n"));
  console.log("PASS: first-run setup, encrypted session restore, automatic daily timer, 100-day program, journal risk math, trade save, screenshot storage, calendar, backup export/import, manual notes and discipline checklist.");
} finally {
  await browser.close();
}
