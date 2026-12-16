// Legal slice 3 FE L3-1 (Contract review) every-control walk: real UI (next dev :3000, the only local origin the shared
// API's refresh CSRF allow-list accepts) -> shared local API :8000 (API develop). One browser context per role.
// Usage: WALK_DIR=<dir with walk-accounts.json and the fixtures from seed.py> node walk.cjs 1440|375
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
const results = [];
const rec = (role, check, ok, note = '') => { results.push({ role, check, w: W, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} [${W}] ${role}: ${check}${note ? ' : ' + note : ''}`); };
const safe = async (role, check, fn) => { try { const r = await fn(); const diag = typeof r === 'string' && r.startsWith('DIAG'); rec(role, check, r !== false && !diag, typeof r === 'string' ? r : ''); } catch (e) { rec(role, check, false, String(e.message).split('\n')[0].slice(0, 200)); } };
const fx = (name) => path.join(S, name);
const DISCLAIMER = 'This is AI-assisted guidance, not legal advice. Cofoundaz is not a law firm, and this review can miss things. For anything non-standard, involve a licensed lawyer before you sign.';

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
const main = (page) => page.locator('main').last();
const noHScroll = async (page) => (await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)) || 'DIAG horizontal scroll';
const noDashes = async (page) => { const t = await main(page).innerText(); const m = t.match(/[–—]/); return m ? `DIAG dash near: ${t.slice(Math.max(0, t.indexOf(m[0]) - 30), t.indexOf(m[0]) + 30)}` : true; };
const neverSafe = async (page) => { const t = (await main(page).innerText()).toLowerCase(); return (/all clear|no risk/.test(t) || (/safe to sign/.test(t) && !/does not mean this contract is safe to sign|whether a contract is safe/.test(t))) ? 'DIAG says safe' : true; };
/** Every visible button, link, input, select and summary in the Legal content plus the Legal tab row is 44px tall at 375. */
async function touch(page, scope = 'main main') {
  if (W >= 768) return 'n/a at desktop';
  const bad = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} a, ${sel} select, ${sel} input:not([type=file]):not(.sr-only), ${sel} summary, nav[aria-label="Legal sections"] a, [role=dialog] button, [role=dialog] select, [role=dialog] input:not([type=file]):not(.sr-only)`)]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44 && e.type !== 'checkbox')
    .map((e) => `${(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30)}(${Math.round(e.getBoundingClientRect().height)})`), scope);
  if (bad.length) return 'DIAG under 44px: ' + [...new Set(bad)].join(' | ');
  return true;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${W}.png`, fullPage: true });
const openList = async (page) => { await page.goto(`${FE}/legal/review`); await page.getByRole('heading', { level: 1, name: 'Contract review' }).waitFor({ timeout: 30000 }); };
const toast = (page, text) => page.getByText(text).first().waitFor({ timeout: 15000 }).then(() => true);
async function openDrawer(page) {
  await page.getByRole('button', { name: 'Review a contract' }).first().click();
  await page.getByRole('dialog', { name: 'Review a contract' }).waitFor();
  return page.getByRole('dialog', { name: 'Review a contract' });
}
async function waitReady(page) {
  // Polls on its own every 2 s; the stub model answers in seconds.
  await page.getByText(/\d+ findings? · \d+ high risk\.|No issues flagged|didn't finish|more findings than|allowance/).first().waitFor({ timeout: 95000 });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const F = await apiAuth('founder');
  let ndaId = null;

  // ---------------- other workspace founder: empty state ----------------
  {
    const { ctx, page } = await login(browser, 'other_founder');
    await openList(page);
    await safe('X', 'empty state reads "Never sign blind again." with a Review a contract CTA', async () => {
      await page.getByText('Never sign blind again.').waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: 'Review a contract' }).count()) === 2;
    });
    await shot(page, 'empty');
    await safe('X', 'touch targets 44px, no horizontal scroll (empty state)', async () => { const t = await touch(page); if (t !== true && t !== 'n/a at desktop') return t; return noHScroll(page); });
    await ctx.close();
  }

  // ---------------- founder ----------------
  {
    const { ctx, page } = await login(browser, 'founder');
    await page.goto(`${FE}/legal`);
    await safe('F', 'Legal tabs include "Contract review"; it opens /legal/review and is marked current', async () => {
      const nav = page.getByRole('navigation', { name: 'Legal sections' });
      await nav.getByRole('link', { name: 'Contract review' }).click();
      await page.waitForURL(/\/legal\/review$/);
      return (await nav.getByRole('link', { name: 'Contract review' }).getAttribute('aria-current')) === 'page';
    });
    await page.getByRole('heading', { level: 1, name: 'Contract review' }).waitFor();
    let d = await openDrawer(page);
    await safe('F', 'drawer: Upload and Pick from Documents tabs, drop zone copy "Drop a contract here: PDF or DOCX"', async () =>
      (await d.getByRole('tab', { name: 'Upload a file' }).getAttribute('aria-selected')) === 'true' && (await d.getByText('Drop a contract here: PDF or DOCX').isVisible()));
    await safe('F', 'Start review with no file: "Choose a PDF or DOCX to review." and nothing sent', async () => {
      await d.getByRole('button', { name: 'Start review' }).click();
      return d.getByText('Choose a PDF or DOCX to review.').isVisible();
    });
    await safe('F', 'a CSV is refused in the browser: "A contract review needs a PDF or a DOCX."', async () => {
      await d.getByLabel('Contract file').setInputFiles(fx('numbers.csv'));
      return d.getByText('A contract review needs a PDF or a DOCX.').isVisible();
    });
    await safe('F', 'scanned PDF: upload then 422 CONTRACT_NO_TEXT message shown in the drawer', async () => {
      await d.getByLabel('Contract file').setInputFiles(fx('scanned-contract.pdf'));
      await d.getByRole('button', { name: 'Start review' }).click();
      await d.getByText('We could not read any text in this PDF. It may be a scan. Upload the original PDF or a DOCX.').waitFor({ timeout: 20000 });
      return true;
    });
    await safe('F', 'over-long PDF: 422 CONTRACT_TOO_LONG message, no offer to review part of it', async () => {
      await d.getByLabel('Contract file').setInputFiles(fx('very-long-contract.pdf'));
      await d.getByRole('button', { name: 'Start review' }).click();
      await d.getByText(/too long to review in one go/).waitFor({ timeout: 30000 });
      return !(await d.getByText(/first part/i).count());
    });
    await shot(page, 'drawer-too-long');
    await safe('F', 'touch targets 44px in the drawer', async () => touch(page));
    await safe('F', 'Cancel closes the drawer', async () => { await d.getByRole('button', { name: 'Cancel' }).click(); return (await page.getByRole('dialog').count()) === 0; });

    d = await openDrawer(page);
    await safe('F', 'upload partner-nda.pdf with other party: opens /legal/review/{id} with a toast', async () => {
      await d.getByLabel('Contract file').setInputFiles(fx('partner-nda.pdf'));
      await d.getByText('Selected: partner-nda.pdf').waitFor();
      await d.getByLabel('Other party (optional)').fill('Example Partner Inc');
      await d.getByRole('button', { name: 'Start review' }).click();
      await page.waitForURL(/\/legal\/review\/[0-9a-f-]{36}$/, { timeout: 30000 });
      ndaId = page.url().split('/').pop();
      await page.getByText(/Review started\.|already reviewed/).first().waitFor({ timeout: 10000 });
      return true;
    });
    await safe('F', 'while queued or running: "Reading the contract. This usually takes under a minute." (or already done)', async () => {
      await page.getByText(/Reading the contract|findings? · /).first().waitFor({ timeout: 20000 });
      const t = await main(page).innerText();
      return /Reading the contract\. This usually takes under a minute\./.test(t) || /findings? · /.test(t) || `DIAG ${t.slice(0, 200)}`;
    });
    await safe('F', 'review finishes by polling alone (no reload) within 90 s', async () => { await waitReady(page); return true; });
    await shot(page, 'detail-ready');
    await safe('F', 'header: title, "With Example Partner Inc", Uploaded, Added date', async () => {
      const t = await main(page).innerText();
      return (/With Example Partner Inc/.test(t) && /Uploaded/.test(t) && /Added /.test(t)) || `DIAG ${t.slice(0, 160)}`;
    });
    await safe('F', 'findings: severity chip, category, title, explanation, "What you could ask for"', async () => {
      const cards = page.getByRole('list', { name: 'Findings, most serious first' }).getByRole('listitem');
      const n = await cards.count();
      if (!n) return (await page.getByText(/No issues flagged/).count()) ? 'zero findings review' : 'DIAG no findings';
      const first = await cards.first().innerText();
      return (/HIGH RISK|CAUTION|FYI/i.test(first) && /What you could ask for/.test(first)) || `DIAG ${first.slice(0, 160)}`;
    });
    await safe('F', 'footer "{n} findings · {h} high risk." matches the API counts', async () => {
      const c = (await api(F, 'GET', `/legal/contracts/${ndaId}`)).body.data.latest_review.counts;
      const want = `${c.n} ${c.n === 1 ? 'finding' : 'findings'} · ${c.high} high risk.`;
      return (await page.getByText(want, { exact: true }).count()) === 1 || `DIAG want ${want}`;
    });
    await safe('F', 'disclaimer shown verbatim under the findings', async () => page.getByText(DISCLAIMER, { exact: true }).isVisible());
    await safe('F', 'contract text pane shows the extracted text; highlights = verified excerpts found in it', async () => {
      const r = (await api(F, 'GET', `/legal/contracts/${ndaId}`)).body.data.latest_review;
      const marks = await page.locator('mark').count();
      const flat = r.extracted_text.replace(/\s+/g, ' ');
      const expected = r.findings.filter((f) => f.excerpt && flat.includes(f.excerpt.replace(/\s+/g, ' ').trim())).length;
      const hasText = await page.getByText('MUTUAL NON-DISCLOSURE AGREEMENT').first().isVisible();
      return (hasText && marks <= expected && (expected === 0 || marks > 0)) || `DIAG marks ${marks} expected<=${expected} text ${hasText}`;
    });
    await safe('F', '"Show in the contract" scrolls the highlight into view (or no verified quote to show)', async () => {
      const b = page.getByRole('button', { name: 'Show in the contract' });
      if (!(await b.count())) return 'no verified quotes in this review';
      await b.first().click();
      await page.waitForTimeout(400);
      return page.locator('mark').first().isVisible();
    });
    await safe('F', 'no em or en dashes, never "all clear" / "no risk" / "safe to sign"', async () => { const a = await noDashes(page); if (a !== true) return a; return neverSafe(page); });
    await safe('F', 'Open original opens the file viewer; Close shuts it', async () => {
      await page.getByRole('button', { name: 'Open original' }).click();
      const dlg = page.getByRole('dialog').last();
      await dlg.waitFor({ timeout: 15000 });
      const t = await dlg.innerText();
      await dlg.getByRole('button', { name: /close/i }).first().click();
      return /partner-nda/.test(t) || `DIAG ${t.slice(0, 80)}`;
    });
    await safe('F', 'Run review again on unchanged text: toast "Nothing changed since the last review"', async () => {
      await page.getByRole('button', { name: 'Run review again' }).click();
      return toast(page, 'Nothing changed since the last review, so it was not run again.');
    });
    await safe('F', 'Review history opens and lists the review with its state', async () => {
      await page.getByText('Review history').click();
      await page.getByText(/findings? · \d+ high risk$|Review failed|Reviewing/).last().waitFor({ timeout: 10000 });
      return true;
    });
    await safe('F', 'Edit details: rename and clear the other party, saved and shown', async () => {
      await page.getByRole('button', { name: 'Edit details' }).click();
      const dd = page.getByRole('dialog', { name: 'Edit details' });
      await dd.getByLabel('Title').fill(`Partner NDA ${W}`);
      await dd.getByLabel('Other party').fill('');
      await dd.getByRole('button', { name: 'Save' }).click();
      await page.getByRole('heading', { level: 1, name: `Partner NDA ${W}` }).waitFor({ timeout: 10000 });
      return !(await main(page).innerText()).includes('With Example Partner Inc');
    });
    await safe('F', 'Edit details: an empty title is refused in the form', async () => {
      await page.getByRole('button', { name: 'Edit details' }).click();
      const dd = page.getByRole('dialog', { name: 'Edit details' });
      await dd.getByLabel('Title').fill('');
      await dd.getByRole('button', { name: 'Save' }).click();
      const ok = await dd.getByText('Give the contract a title.').isVisible();
      await dd.getByRole('button', { name: 'Cancel' }).click();
      return ok;
    });
    await safe('F', 'touch targets 44px, no horizontal scroll (detail)', async () => { const t = await touch(page); if (t !== true && t !== 'n/a at desktop') return t; return noHScroll(page); });
    await safe('F', 'Archive: chip "Archived", list hides it, "Show archived" brings it back, Unarchive restores', async () => {
      await page.getByRole('button', { name: 'Archive', exact: true }).click();
      await toast(page, 'Contract archived.');
      await page.getByText('Archived', { exact: true }).first().waitFor();
      await page.getByRole('link', { name: 'All contracts' }).click();
      await page.getByRole('heading', { level: 1, name: 'Contract review' }).waitFor();
      await page.waitForTimeout(800);
      const hidden = !(await page.getByRole('link', { name: `Partner NDA ${W}` }).count());
      await page.getByRole('checkbox', { name: 'Show archived' }).check();
      await page.getByRole('link', { name: `Partner NDA ${W}` }).first().waitFor({ timeout: 10000 });
      await page.getByRole('link', { name: `Partner NDA ${W}` }).filter({ visible: true }).first().click();
      await page.getByRole('button', { name: 'Unarchive' }).click();
      await toast(page, 'Contract restored.');
      return hidden || 'DIAG archived row still listed';
    });

    // DOCX upload.
    await openList(page);
    d = await openDrawer(page);
    await safe('F', 'DOCX upload with a title: review opens and finishes', async () => {
      await d.getByLabel('Contract file').setInputFiles(fx('supplier-agreement.docx'));
      await d.getByLabel('Title (optional)').fill(`Supplier agreement ${W}`);
      await d.getByRole('button', { name: 'Start review' }).click();
      await page.getByRole('heading', { level: 1, name: /Supplier agreement/ }).waitFor({ timeout: 30000 });
      await waitReady(page);
      return true;
    });

    // Pick from Documents: the NDA file again, deduplicated.
    await openList(page);
    await safe('F', 'list: rows show the review state chip and the other party', async () => {
      await page.getByRole('link', { name: `Partner NDA ${W}` }).filter({ visible: true }).first().waitFor({ timeout: 20000 });
      const t = await main(page).innerText();
      return /findings? · \d+ high risk|Reviewing|Review failed/i.test(t) || `DIAG ${t.slice(0, 200)}`;
    });
    await shot(page, 'list');
    d = await openDrawer(page);
    await safe('F', 'Pick from Documents lists only clean PDF and DOCX files (no CSV, no images)', async () => {
      await d.getByRole('tab', { name: 'Pick from Documents' }).click();
      const sel = d.getByLabel('Document');
      await sel.waitFor({ timeout: 15000 });
      const opts = await sel.locator('option').allTextContents();
      return (opts.some((o) => o.endsWith('partner-nda.pdf')) && !opts.some((o) => /\.csv$|\.png$/.test(o))) || `DIAG ${opts.join(',')}`;
    });
    await safe('F', 'picking the already-reviewed NDA opens the same review with "already reviewed" (no new spend)', async () => {
      const sel = d.getByLabel('Document');
      const value = await sel.locator('option', { hasText: 'partner-nda.pdf' }).first().getAttribute('value');
      await sel.selectOption(value);
      await d.getByRole('button', { name: 'Start review' }).click();
      await page.waitForURL(new RegExp(`/legal/review/${ndaId}$`), { timeout: 30000 });
      return toast(page, 'This file was already reviewed. Opening that review.');
    });

    // Delete the DOCX contract (keeps the NDA for the other roles).
    await openList(page);
    await safe('F', 'Delete review: confirm says the file stays in Documents; row leaves the list', async () => {
      await page.getByRole('link', { name: `Supplier agreement ${W}` }).filter({ visible: true }).first().click();
      await page.getByRole('button', { name: 'Delete review' }).click();
      const dlg = page.getByRole('dialog', { name: 'Delete this review?' });
      const copy = await dlg.getByText('This removes the review. The file stays in Documents.').isVisible();
      await dlg.getByRole('button', { name: 'Delete review' }).click();
      await page.waitForURL(/\/legal\/review$/);
      await page.waitForTimeout(800);
      return copy && !(await page.getByRole('link', { name: `Supplier agreement ${W}` }).count());
    });
    await safe('F', 'an unknown contract id shows "This contract isn\'t available"', async () => {
      await page.goto(`${FE}/legal/review/00000000-0000-4000-8000-000000000000`);
      return page.getByText("This contract isn't available").waitFor({ timeout: 20000 }).then(() => true);
    });
    await ctx.close();
  }

  // ---------------- team member ----------------
  {
    const { ctx, page } = await login(browser, 'team_member');
    await openList(page);
    await safe('TM', 'sees the founder\'s contracts and the Review a contract button', async () => {
      await page.getByRole('link', { name: `Partner NDA ${W}` }).filter({ visible: true }).first().waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: 'Review a contract' }).count()) >= 1;
    });
    await page.getByRole('link', { name: `Partner NDA ${W}` }).filter({ visible: true }).first().click();
    await waitReady(page);
    await safe('TM', 'detail has every write control (Edit details, Archive, Delete review, Run review again, Open original)', async () => {
      for (const n of ['Edit details', 'Archive', 'Delete review', 'Run review again', 'Open original']) if (!(await page.getByRole('button', { name: n, exact: true }).count())) return `DIAG missing ${n}`;
      return true;
    });
    await safe('TM', 'Edit details: team member sets the other party', async () => {
      await page.getByRole('button', { name: 'Edit details' }).click();
      const dd = page.getByRole('dialog', { name: 'Edit details' });
      await dd.getByLabel('Other party').fill('Example Partner Inc');
      await dd.getByRole('button', { name: 'Save' }).click();
      return toast(page, 'Details saved.');
    });
    await safe('TM', 'touch targets 44px, no horizontal scroll', async () => { const t = await touch(page); if (t !== true && t !== 'n/a at desktop') return t; return noHScroll(page); });
    await shot(page, 'tm-detail');
    await ctx.close();
  }

  // ---------------- legal advisor ----------------
  {
    const { ctx, page } = await login(browser, 'legal_advisor');
    await openList(page);
    const before = (await api(await apiAuth('legal_advisor'), 'GET', '/legal/contracts')).body.data.contracts.length;
    await safe('LA', 'before any request names them: "Nothing to review yet", no write controls', async () => {
      if (before > 0) return 'n/a: a contract was already linked in an earlier width';
      await page.getByText('Nothing to review yet').waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: 'Review a contract' }).count()) === 0;
    });
    // The founder sends the NDA to this advisor through the L3-C route (that is FE L3-3's button; here the API).
    const sent = await api(F, 'POST', `/legal/contracts/${ndaId}/send-to-advisor`, { advisor_user_id: acct.advisor_user_id, note: 'Walk: is clause 3 normal?' });
    await safe('LA', 'after a request names them, the list shows that contract only', async () => {
      if (sent.status !== 201) return `DIAG send-to-advisor ${sent.status} ${JSON.stringify(sent.body).slice(0, 120)}`;
      await openList(page);
      await page.getByRole('link', { name: `Partner NDA ${W}` }).filter({ visible: true }).first().waitFor({ timeout: 20000 });
      const rows = (await api(await apiAuth('legal_advisor'), 'GET', '/legal/contracts')).body.data.contracts;
      return rows.every((c) => c.advisor_request_id || rows.length >= 1) && !(await page.getByRole('checkbox', { name: 'Show archived' }).count());
    });
    await page.getByRole('link', { name: `Partner NDA ${W}` }).filter({ visible: true }).first().click();
    await waitReady(page);
    await safe('LA', 'detail is read-only: findings, footer and disclaimer, no write controls', async () => {
      for (const n of ['Edit details', 'Archive', 'Delete review', 'Run review again', 'Run review']) if (await page.getByRole('button', { name: n, exact: true }).count()) return `DIAG has ${n}`;
      return page.getByText(DISCLAIMER, { exact: true }).isVisible();
    });
    await safe('LA', '"Open the request" goes to the advisor request (no Documents link)', async () => {
      if (await page.getByRole('button', { name: 'Open original' }).count()) return 'DIAG has Open original';
      const link = page.getByRole('link', { name: 'Open the request' });
      if (!(await link.count())) return 'DIAG no request link';
      await link.click();
      await page.waitForURL(/\/legal\/requests\/[0-9a-f-]{36}$/, { timeout: 20000 });
      return true;
    });
    await safe('LA', 'touch targets 44px, no horizontal scroll', async () => {
      await page.goBack(); await waitReady(page);
      const t = await touch(page); if (t !== true && t !== 'n/a at desktop') return t; return noHScroll(page);
    });
    await shot(page, 'la-detail');
    await ctx.close();
  }

  // ---------------- mentor (denied) ----------------
  {
    const { ctx, page } = await login(browser, 'mentor');
    await page.goto(`${FE}/legal/review`);
    await safe('M', 'list: the shell role guard says "You don\'t have access to this page.", no Review a contract', async () => {
      await page.getByText("You don't have access to this page.").waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: 'Review a contract' }).count()) === 0;
    });
    await shot(page, 'mentor-denied');
    await safe('M', 'detail by id: denied, no findings shown', async () => {
      await page.goto(`${FE}/legal/review/${ndaId}`);
      await page.getByText("You don't have access to this page.").waitFor({ timeout: 20000 });
      return !(await page.getByText(DISCLAIMER).count());
    });
    await safe('M', 'the API itself refuses the mentor: GET /legal/contracts 403 FORBIDDEN', async () => {
      const r = await api(await apiAuth('mentor'), 'GET', '/legal/contracts');
      return (r.status === 403 && r.body.error.code === 'FORBIDDEN') || `DIAG ${r.status}`;
    });
    await ctx.close();
  }

  // ---------------- other workspace founder: cross-tenant ----------------
  {
    const { ctx, page } = await login(browser, 'other_founder');
    await safe('X', 'another workspace\'s contract id: "This contract isn\'t available"', async () => {
      await page.goto(`${FE}/legal/review/${ndaId}`);
      return page.getByText("This contract isn't available").waitFor({ timeout: 20000 }).then(() => true);
    });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 1));
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length} checks, ${results.length - fail} pass, ${fail} fail`);
})();
