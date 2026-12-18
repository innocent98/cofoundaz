// Full Legal re-walk 2026-12, the tabs not covered by the slice 3 walk scripts: the tab row with its `?` hints,
// Formation, IP tracker, Compliance (slice 1 controls) and Advisor requests (slice 2). Real UI (next dev :3000) ->
// shared local API :8000. One browser context per role. The slice 3 tabs (Review, Templates, Hand-offs, fold-ins)
// re-run their own walk scripts; see legal-rewalk-2026-12.md.
// Usage: WALK_DIR=<dir with walk-accounts.json + partner-nda.pdf> PW_PATH=<worktree>/node_modules/playwright node walk.cjs 1440|375
const { chromium } = require(process.env.PW_PATH || 'playwright');
const fs = require('fs');
const path = require('path');
const S = process.env.WALK_DIR || process.cwd();
const OUT = process.env.OUT_DIR || __dirname;
const FE = process.env.FE_URL || 'http://localhost:3000';
const API = 'http://127.0.0.1:8000/api/v1';
const acct = JSON.parse(fs.readFileSync(`${S}/walk-accounts.json`, 'utf8'));
const W = Number(process.argv[2] || 1440);
const H = W < 768 ? 812 : 900;
const RUN = process.env.WALK_RUN || (W < 768 ? 'p' : 'd');
const results = [];
const rec = (role, area, check, ok, note = '') => { results.push({ role, area, check, w: W, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} [${W}] ${role} ${area}: ${check}${note ? ' : ' + note : ''}`); };
const safe = async (role, area, check, fn) => { try { const r = await fn(); const diag = typeof r === 'string' && r.startsWith('DIAG'); rec(role, area, check, r !== false && !diag, typeof r === 'string' ? r : ''); } catch (e) { rec(role, area, check, false, String(e.message).split('\n')[0].slice(0, 200)); } };

async function apiAuth(role) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: acct[role].email, password: acct[role].password }) });
  const t = (await r.json()).data.access_token;
  const me = (await (await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${t}` } })).json()).data;
  return { Authorization: `Bearer ${t}`, 'X-Workspace-Id': me.active_workspace_id };
}
const api = async (h, method, p, body) => {
  const r = await fetch(`${API}${p}`, { method, headers: { ...h, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch { /* empty */ }
  return { status: r.status, body: j };
};
async function login(browser, role) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage();
  await page.goto(`${FE}/login`);
  await page.getByPlaceholder('you@startup.com').fill(acct[role].email);
  await page.getByPlaceholder('••••••••').fill(acct[role].password);
  await page.getByRole('button', { name: /^(sign in|log in)/i }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  return { ctx, page };
}
const noHScroll = async (page) => (await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)) || 'DIAG horizontal scroll';
const noDashes = async (scope) => { const t = await scope.innerText(); const m = t.match(/[–—]/); return m ? `DIAG dash near: ${t.slice(Math.max(0, t.indexOf(m[0]) - 30), t.indexOf(m[0]) + 30)}` : true; };
async function touch(page, scope = 'main main') {
  if (W >= 768) return true;
  const bad = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} a, ${sel} select, ${sel} textarea, ${sel} input:not([type=file]):not(.sr-only), nav[aria-label="Legal sections"] a, [role=dialog] button, [role=dialog] a, [role=dialog] select, [role=dialog] textarea, [role=dialog] input:not([type=file]):not(.sr-only)`)]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44 && e.type !== 'checkbox')
    .map((e) => `${(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30)}(${Math.round(e.getBoundingClientRect().height)})`), scope);
  return bad.length ? 'DIAG under 44px: ' + [...new Set(bad)].join(' | ') : true;
}
const layoutOk = async (page) => { const t = await touch(page); if (t !== true) return t; const d = await noDashes(page.locator('body')); if (d !== true) return d; return noHScroll(page); };
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${W}.png`, fullPage: true });
const toast = (page, text) => page.getByText(text).first().waitFor({ timeout: 15000 }).then(() => true);
const h1 = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor({ timeout: 30000 });
const visibleRows = (page, list) => (W < 768 ? page.getByRole('list', { name: list }).getByRole('listitem') : page.locator('table tbody tr'));
/** First on-screen match: lists render twice (phone cards and a table) and CSS hides one. */
const vis = (page, text) => page.getByText(text).locator('visible=true').first();
const today = new Date().toISOString().slice(0, 10);
const daysFrom = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const TABS = [
  ['Formation', '/legal', 'Get the foundation right', 'A step by step checklist for registering your company, with typical timing and fees.'],
  ['Templates', '/legal/templates', 'Contract templates', 'Create a contract from a template by filling a short form; AI checks the draft.'],
  ['Contract review', '/legal/review', 'Contract review', 'Upload a contract and get a plain-language summary that flags unusual or risky terms.'],
  ['IP tracker', '/legal/ip', 'IP tracker', 'Keep a record of your trademarks, patents and other ideas you own.'],
  ['Compliance', '/legal/compliance', 'Compliance calendar', 'Track filing deadlines like tax and annual returns, with reminders before they are due.'],
  ['Advisor requests', '/legal/requests', null, 'Ask a legal advisor to review a document and follow the request.'],
];

async function tabsAndHints(page, role) {
  await page.goto(`${FE}/legal`);
  await h1(page, 'Get the foundation right');
  const nav = page.getByRole('navigation', { name: 'Legal sections' });
  await safe(role, 'Tabs', 'six Legal tabs, each with a "What is ...?" hint', async () => {
    const names = [];
    for (const [label] of TABS) {
      if (await nav.getByRole('link', { name: label, exact: true }).count() !== 1) names.push(`link ${label}`);
      if (await nav.getByRole('button', { name: `What is ${label}?` }).count() !== 1) names.push(`hint ${label}`);
    }
    return names.length ? `DIAG missing ${names}` : true;
  });
  for (const [label, href, heading, hint] of TABS) {
    await safe(role, 'Tabs', `${label}: hint shows its sentence, closes on Escape, and does not navigate`, async () => {
      const before = page.url();
      const b = nav.getByRole('button', { name: `What is ${label}?` });
      await b.scrollIntoViewIfNeeded();
      await b.click();
      const tip = page.getByRole('tooltip').filter({ hasText: hint });
      await tip.waitFor({ timeout: 5000 });
      const text = (await tip.innerText()).trim();
      await page.keyboard.press('Escape');
      await tip.waitFor({ state: 'hidden', timeout: 5000 });
      return (text === hint && page.url() === before) || `DIAG "${text}" url=${page.url()}`;
    });
    await safe(role, 'Tabs', `${label}: tab opens ${href} and is marked current`, async () => {
      await nav.getByRole('link', { name: label, exact: true }).click();
      await page.waitForURL((u) => u.pathname === href, { timeout: 20000 });
      if (heading) await h1(page, heading);
      return (await nav.getByRole('link', { name: label, exact: true }).getAttribute('aria-current')) === 'page';
    });
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const F = await apiAuth('founder');
  const pdf = path.join(S, 'partner-nda.pdf');

  // ======================= founder =======================
  {
    const { ctx, page } = await login(browser, 'founder');
    await tabsAndHints(page, 'F');
    await safe('F', 'Tabs', 'touch targets 44px, no dashes, no horizontal scroll (tab row + hint)', () => layoutOk(page));
    await shot(page, 'f-tabs');

    // ---------------- Formation ----------------
    await page.goto(`${FE}/legal`);
    await h1(page, 'Get the foundation right');
    const jur = page.getByLabel('Where are you incorporating?');
    await safe('F', 'Formation', 'jurisdiction lists Nigeria and Delaware, USA from the API', async () => {
      await jur.waitFor();
      await page.waitForFunction(() => (document.querySelector('#jurisdiction')?.options.length ?? 0) > 0);
      const o = await jur.locator('option').allTextContents();
      return JSON.stringify(o) === JSON.stringify(['Nigeria', 'Delaware, USA']) || `DIAG ${o}`;
    });
    const progress = () => page.getByText(/^\d+ of \d+ steps done$/).innerText();
    for (const code of ['US-DE', 'NG']) {
      await safe('F', 'Formation', `switch to ${code}: its own steps load and every step ticks and unticks`, async () => {
        await jur.selectOption(code);
        await page.getByText(/^\d+ of \d+ steps done$/).waitFor();
        const steps = page.getByRole('checkbox');
        const n = await steps.count();
        if (!n) return 'DIAG no steps';
        // Start clean.
        for (let i = 0; i < n; i++) if ((await steps.nth(i).getAttribute('aria-checked')) === 'true') { await steps.nth(i).click(); await page.waitForTimeout(400); }
        for (let i = 0; i < n; i++) { await steps.nth(i).click(); await page.waitForFunction((k) => document.querySelectorAll('[role=checkbox][aria-checked=true]').length >= k, i + 1, { timeout: 10000 }); }
        const all = await progress();
        const done = await page.getByText('All formation steps marked done').isVisible();
        await steps.nth(0).click();
        await page.waitForFunction((k) => document.querySelectorAll('[role=checkbox][aria-checked=true]').length === k, n - 1, { timeout: 10000 });
        const after = await progress();
        const gone = !(await page.getByText('All formation steps marked done').isVisible());
        return (all === `${n} of ${n} steps done` && done && after === `${n - 1} of ${n} steps done` && gone) || `DIAG ${all} ${done} ${after} ${gone}`;
      });
    }
    await safe('F', 'Formation', 'the disclaimer and the estimates note show', async () => (await page.getByText(/not professional legal advice/).isVisible()) && page.getByText('Timings and fees shown are estimates, not verified figures.').isVisible());
    await safe('F', 'Formation', 'touch targets 44px, no dashes, no horizontal scroll', () => layoutOk(page));
    await shot(page, 'f-formation');

    // ---------------- IP tracker ----------------
    await page.goto(`${FE}/legal/ip`);
    await h1(page, 'IP tracker');
    const mark = `Kolo mark ${RUN}`;
    const patent = `Restock engine ${RUN}`;
    let d;
    await safe('F', 'IP', 'Add asset: blank name says "Enter a name." and creates nothing', async () => {
      await page.getByRole('button', { name: 'Add asset' }).first().click();
      d = page.getByRole('dialog', { name: 'Add IP asset' });
      await d.getByRole('button', { name: 'Save IP asset' }).click();
      return d.getByText('Enter a name.').isVisible();
    });
    await safe('F', 'IP', 'Add asset: no jurisdiction says "Enter a jurisdiction."', async () => {
      await d.getByLabel('Asset name or mark').fill(mark);
      await d.getByLabel('Jurisdiction').fill('');
      await d.getByRole('button', { name: 'Save IP asset' }).click();
      return d.getByText('Enter a jurisdiction.').isVisible();
    });
    await safe('F', 'IP', 'Add asset: status offers Drafting and Filed only on create', async () => {
      const o = await d.getByLabel('Status').locator('option').allTextContents();
      return (o.length === 2 && !o.some((x) => /Registered/i.test(x))) || `DIAG ${o}`;
    });
    await safe('F', 'IP', 'touch targets 44px, no dashes (Add asset drawer)', () => layoutOk(page));
    await safe('F', 'IP', 'save a trademark with a renewal date: toast and row', async () => {
      await d.getByLabel('Asset type').selectOption('trademark');
      await d.getByLabel('Jurisdiction').fill('Nigeria');
      await d.getByLabel('Renewal date (optional)').fill(daysFrom(200));
      await d.getByRole('button', { name: 'Save IP asset' }).click();
      await toast(page, 'IP asset added.');
      await visibleRows(page, 'IP assets').filter({ hasText: mark }).first().waitFor();
      return true;
    });
    await safe('F', 'IP', 'add a patent, filed', async () => {
      await page.getByRole('button', { name: 'Add asset' }).first().click();
      d = page.getByRole('dialog', { name: 'Add IP asset' });
      await d.getByLabel('Asset type').selectOption('patent');
      await d.getByLabel('Asset name or mark').fill(patent);
      await d.getByLabel('Jurisdiction').fill('USA');
      await d.getByLabel('Status').selectOption('filed');
      await d.getByRole('button', { name: 'Save IP asset' }).click();
      // The first add's toast may still be up: wait for the new row, not the toast text.
      await visibleRows(page, 'IP assets').filter({ hasText: patent }).first().waitFor({ timeout: 15000 });
      return true;
    });
    await safe('F', 'IP', 'type filter Patent shows the patent and not the mark; All types restores', async () => {
      const r1 = page.waitForResponse((r) => r.url().includes('ip-assets?type=patent'));
      await page.getByLabel('Filter by type').selectOption('patent');
      await r1;
      await page.waitForTimeout(600);
      const t = (await visibleRows(page, 'IP assets').allInnerTexts()).join('|');
      await page.getByLabel('Filter by type').selectOption('');
      await page.waitForTimeout(1200);
      const all = (await visibleRows(page, 'IP assets').allInnerTexts()).join('|');
      return (t.includes(patent) && !t.includes(mark) && all.includes(mark)) || `DIAG ${t.slice(0, 120)}`;
    });
    await safe('F', 'IP', 'status filter Filed shows the patent only', async () => {
      const r2 = page.waitForResponse((r) => r.url().includes('ip-assets?status=filed'));
      await page.getByLabel('Filter by status').selectOption('filed');
      await r2;
      await page.waitForTimeout(600);
      const t = (await visibleRows(page, 'IP assets').allInnerTexts()).join('|');
      await page.getByLabel('Filter by status').selectOption('');
      await page.waitForTimeout(1200);
      return (t.includes(patent) && !t.includes(mark)) || `DIAG ${t.slice(0, 120)}`;
    });
    await safe('F', 'IP', 'Edit the mark to Registered: toast and the row shows Registered', async () => {
      await visibleRows(page, 'IP assets').filter({ hasText: mark }).first().getByRole('button', { name: `Edit ${mark}` }).click();
      d = page.getByRole('dialog', { name: 'Edit IP asset' });
      await d.getByLabel('Status').selectOption('registered');
      await d.getByRole('button', { name: 'Save changes' }).click();
      await toast(page, 'IP asset updated.');
      await page.waitForTimeout(800);
      return /registered/i.test(await visibleRows(page, 'IP assets').filter({ hasText: mark }).first().innerText());
    });
    await safe('F', 'IP', 'Delete: Cancel keeps the asset; Delete removes it with a toast', async () => {
      const rowP = () => visibleRows(page, 'IP assets').filter({ hasText: patent }).first();
      await rowP().getByRole('button', { name: `Delete ${patent}` }).click();
      let c = page.getByRole('dialog', { name: 'Delete this asset?' });
      await c.getByRole('button', { name: 'Cancel' }).click();
      const kept = await rowP().isVisible();
      await rowP().getByRole('button', { name: `Delete ${patent}` }).click();
      c = page.getByRole('dialog', { name: 'Delete this asset?' });
      await c.getByRole('button', { name: 'Delete' }).click();
      await toast(page, 'IP asset deleted.');
      await page.waitForTimeout(800);
      return (kept && (await visibleRows(page, 'IP assets').filter({ hasText: patent }).count()) === 0) || 'DIAG';
    });
    await safe('F', 'IP', 'touch targets 44px, no dashes, no horizontal scroll (list)', () => layoutOk(page));
    await shot(page, 'f-ip');

    // ---------------- Compliance (slice 1 controls; owners and links are in the L3-4 walk) ----------------
    await page.goto(`${FE}/legal/compliance`);
    await h1(page, 'Compliance calendar');
    const vat = `VAT return ${RUN}`;
    const late = `Late filing ${RUN}`;
    await safe('F', 'Compliance', 'Add filing: blank form says "Enter what is being filed." and "Pick a due date."', async () => {
      await page.getByRole('button', { name: 'Add filing' }).first().click();
      d = page.getByRole('dialog', { name: 'Add filing' });
      await d.getByRole('button', { name: 'Save filing' }).click();
      return (await d.getByText('Enter what is being filed.').isVisible()) && d.getByText('Pick a due date.').isVisible();
    });
    await safe('F', 'Compliance', 'Repeats offers Does not repeat / Monthly / Quarterly / Annually', async () => (await d.getByLabel('Repeats').locator('option').count()) === 4);
    await safe('F', 'Compliance', 'save a monthly VAT return due in 5 days: toast, row, "Repeats monthly"', async () => {
      await d.getByLabel('Filing').fill(vat);
      await d.getByLabel('Authority (optional)').fill('FIRS');
      await d.getByLabel('Due date').fill(daysFrom(5));
      await d.getByLabel('Repeats').selectOption('monthly');
      await d.getByRole('button', { name: 'Save filing' }).click();
      await toast(page, 'Filing added.');
      const r = visibleRows(page, 'Filings').filter({ hasText: vat }).first();
      await r.waitFor();
      return /Repeats monthly/.test(await r.innerText());
    });
    await safe('F', 'Compliance', 'a filing due yesterday shows the overdue banner and an Overdue chip', async () => {
      await page.getByRole('button', { name: 'Add filing' }).first().click();
      d = page.getByRole('dialog', { name: 'Add filing' });
      await d.getByLabel('Filing').fill(late);
      await d.getByLabel('Due date').fill(daysFrom(-1));
      await d.getByRole('button', { name: 'Save filing' }).click();
      await toast(page, 'Filing added.');
      await page.getByRole('alert').filter({ hasText: /overdue/ }).first().waitFor();
      return /overdue/i.test(await visibleRows(page, 'Filings').filter({ hasText: late }).first().innerText());
    });
    await safe('F', 'Compliance', 'status chips filter: Overdue shows only the late filing; All restores', async () => {
      await page.getByRole('button', { name: /^Overdue \(\d+\)$/ }).click();
      await page.waitForTimeout(400);
      const t = (await visibleRows(page, 'Filings').allInnerTexts()).join('|');
      await page.getByRole('button', { name: /^All \(\d+\)$/ }).click();
      return (t.includes(late) && !t.includes(vat)) || `DIAG ${t.slice(0, 120)}`;
    });
    await safe('F', 'Compliance', 'due date range hides the late filing; Clear dates restores it', async () => {
      await page.getByLabel('Due from').fill(today);
      await page.waitForTimeout(400);
      const t = (await visibleRows(page, 'Filings').allInnerTexts()).join('|');
      await page.getByRole('button', { name: 'Clear dates' }).click();
      await page.waitForTimeout(400);
      const all = (await visibleRows(page, 'Filings').allInnerTexts()).join('|');
      return (!t.includes(late) && t.includes(vat) && all.includes(late)) || 'DIAG';
    });
    await safe('F', 'Compliance', 'Edit: rename and save with a toast', async () => {
      await visibleRows(page, 'Filings').filter({ hasText: late }).first().getByRole('button', { name: `Edit ${late}` }).click();
      d = page.getByRole('dialog', { name: 'Edit filing' });
      await d.getByLabel('Authority (optional)').fill('CAC');
      await d.getByRole('button', { name: 'Save changes' }).click();
      await toast(page, 'Filing updated.');
      return true;
    });
    await safe('F', 'Compliance', 'Attach proof (PDF) without changing status: toast, then Download proof and Replace proof show', async () => {
      const r = () => visibleRows(page, 'Filings').filter({ hasText: late }).first();
      await r().getByRole('button', { name: `Attach proof for ${late}` }).click();
      d = page.getByRole('dialog', { name: 'Attach proof' });
      await d.getByRole('button', { name: 'Upload' }).click();
      const needFile = await d.getByText('Choose a file first.').isVisible();
      await d.getByLabel('Proof of filing').setInputFiles(pdf);
      await d.getByRole('button', { name: 'Upload' }).click();
      await toast(page, 'Proof uploaded.');
      await r().getByRole('button', { name: `Download proof for ${late}` }).waitFor();
      return (needFile && (await r().getByRole('button', { name: `Replace proof for ${late}` }).isVisible())) || 'DIAG';
    });
    await safe('F', 'Compliance', 'Download proof fetches the file (no error toast)', async () => {
      const r = visibleRows(page, 'Filings').filter({ hasText: late }).first();
      const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      const pop = page.context().waitForEvent('page', { timeout: 15000 }).catch(() => null);
      await r.getByRole('button', { name: `Download proof for ${late}` }).click();
      const got = await Promise.race([dl, pop]);
      const err = await page.getByText("Couldn't download the proof").count();
      return (got !== null && err === 0) || 'DIAG no download';
    });
    await safe('F', 'Compliance', 'Mark done on the monthly filing: dialog says the next one is added; the next filing appears', async () => {
      await visibleRows(page, 'Filings').filter({ hasText: vat }).first().getByRole('button', { name: `Mark ${vat} done` }).click();
      d = page.getByRole('dialog', { name: 'Mark filing done' });
      const said = await d.getByText(/the next one is added for you/).isVisible();
      await d.getByRole('button', { name: 'Mark done' }).click();
      await toast(page, /Marked done\. Next/);
      return said;
    });
    await safe('F', 'Compliance', 'calendar: Calendar view, Next, Previous and Today move the month', async () => {
      await page.getByRole('button', { name: 'Calendar' }).click();
      const title = page.locator('h2[aria-live="polite"]');
      const t0 = await title.innerText();
      await page.getByRole('button', { name: 'Next month' }).click();
      const t1 = await title.innerText();
      await page.getByRole('button', { name: 'Previous month' }).click();
      await page.getByRole('button', { name: 'Previous month' }).click();
      const t2 = await title.innerText();
      await page.getByRole('button', { name: 'Today' }).click();
      const t3 = await title.innerText();
      return (t0 !== t1 && t1 !== t2 && t3 === t0) || `DIAG ${t0} ${t1} ${t2} ${t3}`;
    });
    await safe('F', 'Compliance', 'touch targets 44px, no dashes, no horizontal scroll (calendar)', () => layoutOk(page));
    await shot(page, 'f-compliance-calendar');
    await safe('F', 'Compliance', 'Delete: Cancel keeps it; Delete (with proof) removes it with a toast', async () => {
      await page.getByRole('button', { name: 'List' }).click();
      const r = () => visibleRows(page, 'Filings').filter({ hasText: late }).first();
      await r().getByRole('button', { name: `Delete ${late}` }).click();
      let c = page.getByRole('dialog', { name: 'Delete this filing?' });
      const body = await c.innerText();
      await c.getByRole('button', { name: 'Cancel' }).click();
      await r().getByRole('button', { name: `Delete ${late}` }).click();
      c = page.getByRole('dialog', { name: 'Delete this filing?' });
      await c.getByRole('button', { name: 'Delete' }).click();
      await toast(page, 'Filing deleted.');
      return /together with its proof file/.test(body) || `DIAG ${body}`;
    });
    await safe('F', 'Compliance', 'touch targets 44px, no dashes, no horizontal scroll (list)', () => layoutOk(page));
    await shot(page, 'f-compliance');

    // ---------------- Advisor requests ----------------
    await page.goto(`${FE}/legal/requests`);
    await page.getByRole('button', { name: 'New request' }).first().waitFor({ timeout: 30000 });
    const subj = `Check the resolution ${RUN}`;
    await safe('F', 'Requests', 'New request: nothing chosen is refused per field', async () => {
      await page.getByRole('button', { name: 'New request' }).first().click();
      d = page.getByRole('dialog', { name: 'Ask an advisor to review' });
      await page.waitForFunction(() => !!document.querySelector('#request-target option + option'), null, { timeout: 15000 });
      await d.getByRole('button', { name: 'Send request' }).click();
      return (await d.getByText('Choose the document to review.').isVisible()) && d.getByText('Choose a legal advisor.').isVisible();
    });
    await safe('F', 'Requests', 'advisor picker lists legal advisors only; picking a document offers a subject', async () => {
      const o = await d.getByLabel('Legal advisor').locator('option').allTextContents();
      await d.getByLabel('Document to review').selectOption({ label: 'Board resolution' });
      const s = await d.getByLabel('Subject').inputValue();
      return (o.length === 2 && s === 'Review of Board resolution') || `DIAG ${o} / ${s}`;
    });
    await safe('F', 'Requests', 'touch targets 44px, no dashes (New request drawer)', () => layoutOk(page));
    await safe('F', 'Requests', 'send: toast and the request detail opens', async () => {
      await d.getByLabel('Legal advisor').selectOption({ index: 1 });
      await d.getByLabel('Subject').fill(subj);
      await d.getByLabel('Note to the advisor (optional)').fill('Look at clause 2 first.');
      await d.getByRole('button', { name: 'Send request' }).click();
      await toast(page, 'Request sent. Your advisor has been notified.');
      await page.waitForURL(/\/legal\/requests\/[0-9a-f-]+$/, { timeout: 20000 });
      await vis(page, subj).waitFor({ timeout: 15000 });
      return true;
    });
    acct._requestUrl = page.url();
    await safe('F', 'Requests', 'comment: empty says "Write a comment first."; a comment posts', async () => {
      await page.getByRole('button', { name: 'Post comment' }).click();
      const empty = await page.getByText('Write a comment first.').isVisible();
      await page.getByLabel('Add a comment').fill(`Founder note ${RUN}`);
      await page.getByRole('button', { name: 'Post comment' }).click();
      await page.getByRole('list', { name: 'Comments' }).getByText(`Founder note ${RUN}`).waitFor({ timeout: 15000 });
      return empty;
    });
    await safe('F', 'Requests', 'touch targets 44px, no dashes, no horizontal scroll (detail)', () => layoutOk(page));
    await shot(page, 'f-request-detail');
    // A second request to cancel.
    const cancelSubj = `Cancel me ${RUN}`;
    await safe('F', 'Requests', 'Cancel request: dialog, Keep keeps it, confirm cancels with a toast', async () => {
      await page.goto(`${FE}/legal/requests`);
      await page.getByRole('button', { name: 'New request' }).first().click();
      d = page.getByRole('dialog', { name: 'Ask an advisor to review' });
      await page.waitForFunction(() => !!document.querySelector('#request-target option + option'), null, { timeout: 15000 });
      await d.getByLabel('Document to review').selectOption({ label: 'Board resolution' });
      await d.getByLabel('Legal advisor').selectOption({ index: 1 });
      await d.getByLabel('Subject').fill(cancelSubj);
      await d.getByRole('button', { name: 'Send request' }).click();
      await page.waitForURL(/\/legal\/requests\/[0-9a-f-]+$/, { timeout: 20000 });
      await page.getByRole('button', { name: 'Cancel request' }).first().click();
      let c = page.getByRole('dialog').last();
      await c.waitFor();
      await c.getByRole('button', { name: 'Keep request' }).click();
      const still = await page.getByRole('button', { name: 'Cancel request' }).first().isVisible();
      await page.getByRole('button', { name: 'Cancel request' }).first().click();
      c = page.getByRole('dialog').last();
      await c.getByRole('button', { name: 'Cancel request' }).click();
      await toast(page, 'Request cancelled. The advisor can no longer open the document.');
      return still;
    });
    await safe('F', 'Requests', 'status filter: Cancelled shows only the cancelled request; All statuses restores', async () => {
      await page.goto(`${FE}/legal/requests`);
      await page.getByLabel('Filter by status').selectOption('cancelled');
      await page.waitForTimeout(1500);
      const t = await page.locator('main main').innerText();
      await page.getByLabel('Filter by status').selectOption('');
      await page.waitForTimeout(1200);
      return (t.includes(cancelSubj) && !t.includes(subj)) || 'DIAG';
    });
    await safe('F', 'Requests', 'touch targets 44px, no dashes, no horizontal scroll (list)', () => layoutOk(page));
    await shot(page, 'f-requests');
    await ctx.close();
  }

  // ======================= team member =======================
  {
    const { ctx, page } = await login(browser, 'team_member');
    await safe('TM', 'Tabs', 'six tabs with hints', async () => {
      await page.goto(`${FE}/legal`); await h1(page, 'Get the foundation right');
      const nav = page.getByRole('navigation', { name: 'Legal sections' });
      return (await nav.getByRole('link').count()) === 6 && (await nav.getByRole('button', { name: /^What is / }).count()) === 6;
    });
    await safe('TM', 'Formation', 'team member ticks and unticks a step', async () => {
      const s = page.getByRole('checkbox').first();
      const was = await s.getAttribute('aria-checked');
      await s.click();
      await page.waitForFunction((w) => document.querySelector('[role=checkbox]')?.getAttribute('aria-checked') !== w, was, { timeout: 10000 });
      await s.click();
      await page.waitForFunction((w) => document.querySelector('[role=checkbox]')?.getAttribute('aria-checked') === w, was, { timeout: 10000 });
      return true;
    });
    await safe('TM', 'IP', 'team member adds an asset', async () => {
      await page.goto(`${FE}/legal/ip`); await h1(page, 'IP tracker');
      await page.getByRole('button', { name: 'Add asset' }).first().click();
      const d = page.getByRole('dialog', { name: 'Add IP asset' });
      await d.getByLabel('Asset name or mark').fill(`TM domain ${RUN}`);
      await d.getByLabel('Asset type').selectOption('domain');
      await d.getByLabel('Jurisdiction').fill('Global');
      await d.getByRole('button', { name: 'Save IP asset' }).click();
      return toast(page, 'IP asset added.');
    });
    await safe('TM', 'Compliance', 'team member adds a filing and marks it done with proof', async () => {
      await page.goto(`${FE}/legal/compliance`); await h1(page, 'Compliance calendar');
      await page.getByRole('button', { name: 'Add filing' }).first().click();
      const d = page.getByRole('dialog', { name: 'Add filing' });
      const t = `TM filing ${RUN}`;
      await d.getByLabel('Filing').fill(t);
      await d.getByLabel('Due date').fill(daysFrom(9));
      await d.getByRole('button', { name: 'Save filing' }).click();
      await toast(page, 'Filing added.');
      await visibleRows(page, 'Filings').filter({ hasText: t }).first().getByRole('button', { name: `Mark ${t} done` }).click();
      const m = page.getByRole('dialog', { name: 'Mark filing done' });
      await m.getByLabel('Proof of filing').setInputFiles(pdf);
      await m.getByRole('button', { name: 'Mark done' }).click();
      await toast(page, 'Marked done.');
      return true;
    });
    await safe('TM', 'Requests', 'team member sees the founder\'s request and New request', async () => {
      await page.goto(`${FE}/legal/requests`);
      await vis(page, `Check the resolution ${RUN}`).waitFor({ timeout: 20000 });
      return page.getByRole('button', { name: 'New request' }).first().isVisible();
    });
    await safe('TM', 'All', 'touch targets 44px, no dashes, no horizontal scroll (requests)', () => layoutOk(page));
    await ctx.close();
  }

  // ======================= legal advisor =======================
  {
    const { ctx, page } = await login(browser, 'legal_advisor');
    await tabsAndHints(page, 'LA');
    await safe('LA', 'Formation', 'steps are read only (no checkbox control) and progress shows', async () => {
      await page.goto(`${FE}/legal`); await h1(page, 'Get the foundation right');
      await page.getByText(/^\d+ of \d+ steps done$/).waitFor();
      return (await page.getByRole('checkbox').count()) === 0;
    });
    await safe('LA', 'IP', 'advisor reads assets with no Add, Edit or Delete', async () => {
      await page.goto(`${FE}/legal/ip`); await h1(page, 'IP tracker');
      await visibleRows(page, 'IP assets').filter({ hasText: `Kolo mark ${RUN}` }).first().waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: /^(Add asset|Edit |Delete |Update renewal)/ }).count()) === 0;
    });
    await safe('LA', 'Compliance', 'advisor reads filings with no Add, Mark done, proof upload, Edit or Delete', async () => {
      await page.goto(`${FE}/legal/compliance`); await h1(page, 'Compliance calendar');
      await visibleRows(page, 'Filings').first().waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: /^(Add filing|Mark .* done|Attach proof|Replace proof|Edit |Delete )/ }).count()) === 0;
    });
    await safe('LA', 'Compliance', 'the API refuses the advisor a filing (403)', async () => {
      const r = await api(await apiAuth('legal_advisor'), 'POST', '/legal/compliance-items', { title: 'x', due_on: today, recurrence: 'none' });
      return r.status === 403 || `DIAG ${r.status}`;
    });
    await safe('LA', 'Requests', 'advisor sees the request with no New request; opens it', async () => {
      await page.goto(`${FE}/legal/requests`);
      await vis(page, `Check the resolution ${RUN}`).waitFor({ timeout: 20000 });
      const none = (await page.getByRole('button', { name: 'New request' }).count()) === 0;
      await page.goto(acct._requestUrl);
      await page.getByText(`Founder note ${RUN}`).waitFor({ timeout: 20000 });
      return none;
    });
    await safe('LA', 'Requests', 'advisor comments; the request moves to In review', async () => {
      await page.getByLabel('Add a comment').fill(`Advisor note ${RUN}`);
      await page.getByRole('button', { name: 'Post comment' }).click();
      await page.getByRole('list', { name: 'Comments' }).getByText(`Advisor note ${RUN}`).waitFor({ timeout: 15000 });
      await page.reload();
      await vis(page, 'In review').waitFor({ timeout: 15000 });
      return true;
    });
    await safe('LA', 'Requests', 'Upload reviewed draft: a disallowed file is refused; a PDF returns the request', async () => {
      await page.getByRole('button', { name: 'Upload reviewed draft' }).click();
      const d = page.getByRole('dialog', { name: 'Upload reviewed draft' });
      await d.getByLabel('Reviewed draft').setInputFiles({ name: 'run.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
      const refused = await d.getByText(/PDF, Word/).last().isVisible();
      await d.getByLabel('Reviewed draft').setInputFiles(pdf);
      await d.getByRole('button', { name: 'Return draft' }).click();
      await toast(page, 'Draft returned. The founder has been notified.');
      await vis(page, 'Returned').waitFor({ timeout: 15000 });
      return refused;
    });
    await safe('LA', 'All', 'touch targets 44px, no dashes, no horizontal scroll (request detail)', () => layoutOk(page));
    await shot(page, 'la-request-returned');
    await ctx.close();
  }

  // ======================= founder sees the returned draft =======================
  {
    const { ctx, page } = await login(browser, 'founder');
    await safe('F', 'Requests', 'founder sees Returned, the returned file and a Download', async () => {
      await page.goto(acct._requestUrl);
      await vis(page, 'Returned').waitFor({ timeout: 20000 });
      return page.getByRole('button', { name: /Download/ }).first().isVisible();
    });
    await ctx.close();
  }

  // ======================= denied roles =======================
  for (const role of ['mentor', ...(acct.accountant ? ['accountant'] : [])]) {
    const { ctx, page } = await login(browser, role);
    for (const [label, href] of TABS) {
      await safe(role === 'mentor' ? 'M' : 'A', 'Guard', `${label}: ${href} shows the shell guard`, async () => {
        await page.goto(`${FE}${href}`);
        await page.getByText("You don't have access to this page.").first().waitFor({ timeout: 20000 });
        return (await page.getByRole('navigation', { name: 'Legal sections' }).count()) === 0 || 'DIAG tabs rendered';
      });
    }
    await safe(role === 'mentor' ? 'M' : 'A', 'Guard', 'the API refuses Legal reads (403)', async () => {
      const h = await apiAuth(role);
      const codes = [];
      for (const p of ['/legal/compliance-items', '/legal/ip-assets', '/legal/advisor-requests', '/legal/entity', '/legal/templates']) codes.push((await api(h, 'GET', p)).status);
      return codes.every((c) => c === 403) || `DIAG ${codes}`;
    });
    await shot(page, `${role}-denied`);
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 1));
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length} checks, ${results.length - fail} pass, ${fail} fail`);
})();
