import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { closingMessage, closingTitle, interventions, stages } from '../public/content.js';
import { listen, password, testApp } from './helpers.js';

const projector = { width: 1280, height: 720 };
const phone = { width: 390, height: 844 };
const phases = Object.fromEntries(stages.map(stage => [stage.id, stage.title]));
const awaitState = (page, phase) => page.locator('#stage[data-phase="' + phase + '"]').waitFor();
const awaitText = (page, selector, text) => page.waitForFunction(([selector, text]) =>
  document.querySelector(selector)?.textContent.trim() === text, [selector, text]);

async function openBrowser(t) {
  const executablePath = process.env.BROWSER_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  t.after(() => browser.close());
  return browser;
}

async function pageFor(browser, origin, route, viewport, errors) {
  const context = await browser.newContext({ viewport, isMobile: viewport === phone, hasTouch: viewport === phone });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) errors.push(message.text());
  });
  page.setDefaultTimeout(6000);
  await page.goto(origin + route);
  return { context, page };
}

async function capture(page, name) {
  if (!process.env.SCREENSHOT_DIR) return;
  const directory = resolve(process.env.SCREENSHOT_DIR);
  await mkdir(directory, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: resolve(directory, name + '.png'), animations: 'disabled', fullPage: true });
}

async function fits(page, { vertical = false } = {}) {
  const size = await page.evaluate(() => ({
    viewportWidth: innerWidth, actualWidth: document.documentElement.scrollWidth,
    viewportHeight: innerHeight, actualHeight: document.documentElement.scrollHeight,
    phase: document.querySelector('#stage')?.dataset.phase,
    heights: Object.fromEntries(['.site-header', '.main', '.stage-heading', '.option-display', '.journey', '.site-footer'].map(selector => [selector, document.querySelector(selector)?.getBoundingClientRect().height])),
  }));
  assert.ok(size.actualWidth <= size.viewportWidth, JSON.stringify(size));
  if (vertical) assert.ok(size.actualHeight <= size.viewportHeight + 2, JSON.stringify(size));
}

test('projector, presenter, and three independent phones complete every stage over live updates', { timeout: 45000 }, async t => {
  const { origin } = await testApp(t);
  const browser = await openBrowser(t);
  const errors = [];
  const [presenter, display, ...people] = (await Promise.all([
    pageFor(browser, origin, '/admin', projector, errors),
    pageFor(browser, origin, '/display', projector, errors),
    ...Array.from({ length: 3 }, () => pageFor(browser, origin, '/join', phone, errors)),
  ])).map(item => item.page);
  const [one, two, three] = people;
  const everyone = [display, presenter, ...people];
  const checkPhase = async phase => {
    await Promise.all(everyone.map(page => awaitState(page, phase)));
    await awaitText(presenter, '#admin-stage', phases[phase]);
    await fits(display, { vertical: true }).catch(async error => {
      await capture(display, 'overflow-' + phase);
      throw error;
    });
    await fits(one);
  };
  const adminAction = (action, attributes = '') => presenter.locator('[data-action="' + action + '"]' + attributes).click();
  const advance = async phase => { await adminAction('advance'); await checkPhase(phase); };
  const send = page => page.locator('#ballot-form button').click();
  const choose = async (page, choice) => {
    await page.locator('input[name="choice"][value="' + choice + '"]').check();
    await send(page);
    await page.getByText('تم تسجيل إجابتك').waitFor();
  };
  await presenter.locator('#password').fill(password);
  await presenter.locator('#login-form button').click();
  await checkPhase('LOBBY');
  await awaitText(display, '[data-live="participants"]', '٣');
  await awaitText(presenter, '[data-count="participants"]', '٣');
  assert.equal(await display.locator('#join-link').getAttribute('href'), origin + '/join');
  await display.waitForFunction(() => document.querySelector('.qr-tile img')?.naturalWidth > 0);
  const secondTab = await one.context().newPage();
  await secondTab.goto(origin + '/join');
  await awaitState(secondTab, 'LOBBY');
  await awaitText(display, '[data-live="participants"]', '٣');
  await secondTab.close();
  await capture(display, 'projector-lobby');
  await capture(one, 'phone-lobby');
  await capture(presenter, 'presenter');

  await presenter.locator('[name="savings"]').fill('۲۵');
  await presenter.locator('[name="weeks"]').fill('٤٢');
  await presenter.locator('#settings-form button').click();
  await awaitText(presenter, '#settings-applied', 'تم حفظ الإعدادات.');
  await advance('TIME_POLL');
  await one.locator('#hours').fill('١٦٩');
  await send(one);
  await one.getByRole('alert').getByText('أدخل عدداً صالحاً من ٠ إلى ١٦٨ ساعة.').waitFor();
  await one.locator('#hours').fill('٥');
  await adminAction('voting');
  await one.getByRole('heading', { name: 'المشاركة مغلقة الآن' }).waitFor();
  await adminAction('voting');
  await one.waitForFunction(() => document.querySelector('#hours')?.value === '٥');
  await adminAction('pause');
  await display.getByText('الجلسة متوقفة مؤقتاً.').waitFor();
  await adminAction('pause');
  await one.waitForFunction(() => document.querySelector('#hours')?.value === '٥');
  await two.locator('#hours').fill('٧٫٥');
  await three.locator('#hours').fill('11.5');
  await Promise.all(people.map(send));
  await awaitText(display, '[data-live="time"]', '٣');
  await one.reload();
  await one.getByText('تم تسجيل إجابتك').waitFor();
  await advance('TIME_RESULTS');
  await display.getByText('٢٥٢', { exact: true }).waitFor();
  await display.getByText('إسقاط توضيحي', { exact: false }).waitFor();
  await advance('STUDENT_CASE');
  await advance('INITIAL_VOTE');
  assert.deepEqual(await one.locator('.choice span').allTextContents(), interventions);
  await capture(one, 'phone-vote');
  await Promise.all([choose(one, 0), choose(two, 1), choose(three, 3)]);
  await advance('INITIAL_RESULTS');
  assert.equal(await display.locator('progress').count(), 5);
  await capture(display, 'projector-results');
  await advance('DATA_REVEAL');
  assert.equal(await display.locator('.timeline .turn-line').count(), 3);
  await display.getByText('بداية التغيّر', { exact: true }).waitFor();
  await display.getByText('ولا يثبت السببية.', { exact: false }).waitFor();
  await capture(display, 'projector-dashboard');
  await awaitText(presenter, '#admin-next', closingTitle);

  await three.context().setOffline(true);
  await adminAction('advance');
  await Promise.all([awaitState(display, 'END'), awaitState(one, 'END')]);
  await three.context().setOffline(false);
  await checkPhase('END');
  for (const page of [display, ...people]) {
    assert.deepEqual((await page.locator('#stage').innerText()).split(/\s*\n+\s*/), [closingTitle, closingMessage]);
  }
  assert.equal(await presenter.locator('[data-action="advance"]').isDisabled(), true);
  await capture(display, 'projector-closing');
  await adminAction('mode', '[data-value="demo"]');
  await checkPhase('LOBBY');
  await awaitText(display, '[data-live="participants"]', '٢٤');
  await advance('TIME_POLL');
  await one.getByRole('heading', { name: 'المشاركة مغلقة الآن' }).waitFor();
  await adminAction('mode', '[data-value="live"]');
  await checkPhase('END');
  assert.equal(await presenter.locator('[data-count="initial"]').innerText(), '٣');
  await adminAction('reset-dialog');
  await presenter.locator('dialog button[value="reset"]').click();
  await checkPhase('LOBBY');
  assert.equal(await presenter.locator('[data-count="initial"]').innerText(), '٠');
  assert.deepEqual(errors, []);
});

test('cached projector runs all simulated slides with the server down and reconnects without a reload', { timeout: 25000 }, async t => {
  const { app, origin } = await testApp(t);
  const browser = await openBrowser(t);
  const errors = [];
  const { page } = await pageFor(browser, origin, '/display', projector, errors);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const port = app.server.address().port;
  await app.close();
  try {
    await page.getByRole('button', { name: 'تشغيل العرض الاحتياطي' }).click();
    await awaitText(page, '[data-live="participants"]', '٢٤');
    await page.goto(origin + '/display?demo=1');
    await page.locator('#mode-label').getByText('عرض احتياطي').waitFor();
    for (const { id } of stages.slice(1)) {
      await page.getByRole('button', { name: 'التالي' }).click();
      await awaitState(page, id);
    }
    assert.equal(await page.getByRole('button', { name: 'التالي' }).isDisabled(), true);
    await page.keyboard.press('ArrowRight');
    await awaitState(page, 'DATA_REVEAL');
  } finally {
    await listen(app, port);
  }
  await page.getByRole('button', { name: 'العرض المباشر' }).click();
  await awaitState(page, 'LOBBY');
  await page.locator('#mode-label').getByText('وضع مباشر').waitFor();
  assert.deepEqual(errors, []);
});
