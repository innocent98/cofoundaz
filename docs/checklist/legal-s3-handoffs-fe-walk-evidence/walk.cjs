// Legal slice 3 FE L3-3 (hand-offs) every-control walk: real UI (next dev :3000, the only local origin the shared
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function upload(h, name, mime) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(fx(name))], { type: mime }), name);
  const r = await fetch(`${API}/documents/files`, { method: 'POST', headers: { Authorization: h.Authorization, 'X-Workspace-Id': h['X-Workspace-Id'] }, body: form });
  const f = (await r.json()).data;
  for (let i = 0; i < 30; i++) { const s = (await api(h, 'GET', `/documents/files/${f.id}`)).body.data.scan_status; if (s === 'clean') break; await sleep(1000); }
  return f.id;
}
async function settled(h, id) {
  for (let i = 0; i < 60; i++) { const c = (await api(h, 'GET', `/legal/contracts/${id}`)).body.data; if (!['queued', 'running'].includes(c.latest_review?.status)) return c; await sleep(1500); }
  throw new Error('review did not settle');
}
async function contractFrom(h, name, mime, title) {
  const fileId = await upload(h, name, mime);
  const r = await api(h, 'POST', '/legal/contracts', { file_id: fileId, title, source: 'upload' });
  if (r.status !== 201 && r.status !== 200) throw new Error(`create ${name} ${r.status} ${JSON.stringify(r.body).slice(0, 150)}`);
  return settled(h, r.body.data.contract.id);
}
const openReview = async (page, id) => {
  await page.goto(`${FE}/legal/review/${id}`);
  await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 30000 });
  await page.getByText(/\d+ findings? · \d+ high risk\.|No issues flagged|didn't finish|couldn't|allowance|archived/i).first().waitFor({ timeout: 30000 });
};
const accept = (page) => main(page).getByRole('button', { name: 'Accept & continue to signature' });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const F = await apiAuth('founder');
  const tag = `${W}`;
  const nda = await contractFrom(F, 'partner-nda.pdf', 'application/pdf', `Walk NDA ${tag}`);
  // A generated draft (document target): its review counts until the text is edited in Documents.
  const cat = (await api(F, 'GET', '/legal/templates')).body.data;
  const tkey = (cat.groups.flatMap((g) => g.templates).find((t) => /nda/i.test(t.key)) || cat.groups[0].templates[0]).key;
  const tdet = (await api(F, 'GET', `/legal/templates/${tkey}`)).body.data;
  const values = {};
  for (const f of tdet.form.fields) if (f.required && !f.value) values[f.key] = f.type === 'date' ? '2026-12-16' : `Walk ${f.label}`;
  const gen = await api(F, 'POST', `/legal/templates/${tkey}/generate`, { values, title: `Walk draft ${tag}` });
  if (gen.status !== 201) throw new Error(`generate ${gen.status} ${JSON.stringify(gen.body).slice(0, 150)}`);
  const scanned = await settled(F, gen.body.data.contract.id);
  const docx = await contractFrom(F, 'supplier-agreement.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', `Walk DOCX ${tag}`);
  const arch = await contractFrom(F, 'linked-nda.pdf', 'application/pdf', `Walk archived ${tag}`);
  await api(F, 'PATCH', `/legal/contracts/${arch.id}`, { status: 'archived' });
  console.log(`nda high=${nda.latest_review?.counts?.high} scanned=${scanned.latest_review?.status} docx=${docx.latest_review?.status}`);
  let requestId = null;

  // ---------------- founder ----------------
  {
    const { ctx, page } = await login(browser, 'founder');
    await openReview(page, nda.id);
    await safe('F', '"Next step" card shows both hand-offs and says accepting signs nothing', async () =>
      (await main(page).getByRole('heading', { name: 'Next step' }).count()) === 1 &&
      (await main(page).getByRole('button', { name: 'Send to my legal advisor' }).count()) === 1 &&
      (await accept(page).count()) === 1 &&
      (await main(page).getByText('Accepting does not sign anything. You choose who signs on the next page.').count()) === 1);
    await safe('F', 'review page: no dashes, never "safe to sign", no horizontal scroll, 44px at 375', async () => {
      for (const r of [await noDashes(page), await neverSafe(page), await noHScroll(page), await touch(page)]) if (r !== true) return r;
      return true;
    });
    await shot(page, 'next-step');

    // Send to my legal advisor
    await main(page).getByRole('button', { name: 'Send to my legal advisor' }).click();
    const sd = page.getByRole('dialog', { name: 'Send to my legal advisor' });
    await safe('F', 'send drawer: advisor picker lists only legal advisors, fixed subject, "advisor will also see the AI review" note', async () => {
      await sd.waitFor({ timeout: 10000 });
      const sel = sd.locator('#send-advisor');
      await sel.locator('option').nth(1).waitFor({ state: 'attached', timeout: 15000 });
      const opts = (await sel.locator('option').allInnerTexts()).filter((o) => o.trim() && !/choose/i.test(o));
      if (opts.length !== 1) return `DIAG options ${opts.join(',')}`;
      return (await sd.getByText('Your advisor will also see the AI review of this contract.').count()) === 1 && (await sd.getByText(`Review: Walk NDA ${tag}`).count()) >= 1;
    });
    await safe('F', 'send drawer: Send request with no advisor says "Choose a legal advisor."', async () => {
      await sd.getByRole('button', { name: 'Send request' }).click();
      await sd.getByText('Choose a legal advisor.').waitFor({ timeout: 5000 });
      return true;
    });
    await safe('F', 'send drawer: 44px at 375, no dashes', async () => { if (/[–—]/.test(await sd.innerText())) return 'DIAG dash'; return touch(page, '[role=dialog]'); });
    await shot(page, 'send-drawer');
    await safe('F', 'Send request creates the advisor request, toasts and opens it; the request shows the AI review', async () => {
      await sd.locator('#send-advisor').selectOption({ index: 1 });
      await sd.locator('#send-note').fill('Walk: is clause 3 normal?');
      await sd.getByRole('button', { name: 'Send request' }).click();
      await page.waitForURL(/\/legal\/requests\/[0-9a-f-]+$/, { timeout: 20000 });
      requestId = page.url().split('/').pop();
      await page.getByText('Sent. Your advisor has been notified.').first().waitFor({ timeout: 10000 });
      await main(page).getByRole('heading', { name: 'AI review' }).waitFor({ timeout: 20000 });
      return true;
    });
    await safe('F', 'contract page now links back: "Sent to your legal advisor: open the request"', async () => {
      await openReview(page, nda.id);
      const l = main(page).getByRole('link', { name: /open the request/i });
      await l.click();
      await page.waitForURL(new RegExp(`/legal/requests/${requestId}$`), { timeout: 15000 });
      return true;
    });

    // Accept: high risk confirm
    await openReview(page, nda.id);
    const high = nda.latest_review?.counts?.high || 0;
    await safe('F', `Accept on a PDF with ${high} high risk finding(s) opens the high risk dialog; Continue stays off until the box is ticked`, async () => {
      if (!high) return 'DIAG stub gave no high risk finding';
      await accept(page).click();
      const d = page.getByRole('dialog', { name: 'High risk findings' });
      await d.waitFor({ timeout: 15000 });
      const q = `This contract has ${high} high risk finding${high === 1 ? '' : 's'}. Continue to signature anyway?`;
      if (!(await d.getByText(q).count())) return 'DIAG question copy';
      return await d.getByRole('button', { name: 'Continue to signature' }).isDisabled();
    });
    await safe('F', 'high risk dialog: Go back closes it and nothing is accepted', async () => {
      const d = page.getByRole('dialog', { name: 'High risk findings' });
      await d.getByRole('button', { name: 'Go back' }).click();
      await d.waitFor({ state: 'detached', timeout: 5000 });
      return (await api(F, 'GET', `/legal/contracts/${nda.id}`)).body.data.status === 'open';
    });
    await safe('F', 'high risk dialog: tick, Continue, contract accepted, routed to the signatures page for its PDF', async () => {
      await accept(page).click();
      const d = page.getByRole('dialog', { name: 'High risk findings' });
      await d.waitFor({ timeout: 15000 });
      if (W < 768) { const tr = await touch(page, '[role=dialog]'); if (tr !== true) return tr; }
      await shot(page, 'high-risk-dialog');
      await d.getByRole('checkbox', { name: 'I have read the high risk findings' }).check();
      await d.getByRole('button', { name: 'Continue to signature' }).click();
      await page.waitForURL(/\/documents\/signatures\?file=[0-9a-f-]+$/, { timeout: 30000 });
      const c = (await api(F, 'GET', `/legal/contracts/${nda.id}`)).body.data;
      return c.status === 'accepted' && page.url().endsWith(`file=${nda.target.id}`) || `DIAG ${c.status} ${page.url()}`;
    });
    await safe('F', 'accepted contract shows the Accepted chip on its page and in the list', async () => {
      await openReview(page, nda.id);
      if (!(await main(page).getByText(/^accepted$/i).count())) return 'DIAG page chip';
      await page.goto(`${FE}/legal/review`);
      const row = main(page).getByText(`Walk NDA ${tag}`).locator('visible=true').first();
      await row.waitFor({ timeout: 20000 });
      return (await main(page).getByText(/^accepted$/i).locator('visible=true').count()) >= 1;
    });

    // Accept: not reviewed. Edit the generated draft in Documents, so the review no longer covers the text to sign.
    await safe('F', 'founder edits the generated draft in Documents and saves it', async () => {
      await page.goto(`${FE}/documents/${scanned.target.id}`);
      const ta = main(page).locator('textarea').first();
      await ta.waitFor({ timeout: 30000 });
      await ta.fill(((await ta.inputValue()) || '') + ' Walk edit after the review.');
      await page.getByRole('button', { name: /^Save/ }).first().click();
      await page.getByText('Saved', { exact: true }).first().waitFor({ timeout: 15000 });
      return true;
    });
    await openReview(page, scanned.id);
    await safe('F', 'Accept on the edited draft opens the separate not-reviewed dialog with Run review and Continue without a review', async () => {
      await accept(page).click();
      const d = page.getByRole('dialog', { name: 'This version has not been reviewed. Continue to signature anyway?' });
      await d.waitFor({ timeout: 15000 });
      if ((await page.getByRole('dialog', { name: 'High risk findings' }).count())) return 'DIAG merged dialogs';
      if (W < 768) { const tr = await touch(page, '[role=dialog]'); if (tr !== true) return tr; }
      await shot(page, 'unreviewed-dialog');
      return (await d.getByRole('button', { name: 'Run review' }).count()) === 1 && (await d.getByRole('button', { name: 'Continue without a review' }).count()) === 1;
    });
    await safe('F', 'not-reviewed dialog: Continue without a review accepts and routes to signatures', async () => {
      const d = page.getByRole('dialog', { name: /has not been reviewed/ });
      await d.getByRole('button', { name: 'Continue without a review' }).click();
      const prep = await page.getByText('Preparing the PDF for signing').first().waitFor({ timeout: 4000 }).then(() => true, () => false);
      await page.waitForURL(/\/documents\/signatures\?file=/, { timeout: 45000 });
      const c = (await api(F, 'GET', `/legal/contracts/${scanned.id}`)).body.data;
      return (c.status === 'accepted' && !page.url().endsWith(`file=${scanned.target.id}`)) ? (prep ? 'exported PDF; scan wait shown' : 'exported PDF; scan already clean') : `DIAG ${c.status} ${page.url()}`;
    });

    // DOCX
    await openReview(page, docx.id);
    await safe('F', 'Accept on a DOCX shows the API\'s PDF-only message and stays on the page', async () => {
      const r = await api(F, 'POST', `/legal/contracts/${docx.id}/accept`, { acknowledge_high_risk: true, acknowledge_unreviewed: true });
      const msg = r.body?.error?.message;
      if (r.status !== 422 || !msg) return `DIAG api ${r.status}`;
      await accept(page).click();
      const dlg = page.getByRole('dialog');
      for (let i = 0; i < 2; i++) {
        await page.waitForTimeout(800);
        if (await dlg.count()) {
          const n = await dlg.first().getAttribute('aria-label') || '';
          const hr = dlg.first().getByRole('checkbox');
          if (await hr.count()) await hr.check();
          await dlg.first().getByRole('button', { name: /Continue/ }).last().click();
        }
      }
      await main(page).getByText(msg).waitFor({ timeout: 15000 });
      return /\/legal\/review\//.test(page.url());
    });

    // Archived
    await openReview(page, arch.id);
    await safe('F', 'archived contract offers no hand-offs, only "Unarchive it" guidance', async () =>
      (await accept(page).count()) === 0 && (await main(page).getByRole('button', { name: 'Send to my legal advisor' }).count()) === 0 &&
      (await main(page).getByText(/Unarchive it to send it to an advisor/).count()) === 1);
    await ctx.close();
  }

  // ---------------- team member ----------------
  {
    const { ctx, page } = await login(browser, 'team_member');
    await openReview(page, docx.id);
    await safe('TM', 'team member sees both hand-offs', async () =>
      (await main(page).getByRole('button', { name: 'Send to my legal advisor' }).count()) === 1 && (await accept(page).count()) === 1);
    await safe('TM', '44px at 375', () => touch(page));
    await ctx.close();
  }

  // ---------------- legal advisor ----------------
  {
    const { ctx, page } = await login(browser, 'legal_advisor');
    await page.goto(`${FE}/legal/requests/${requestId}`);
    await safe('LA', 'advisor\'s request shows the AI review: findings, counts, disclaimer', async () => {
      const h = main(page).getByRole('heading', { name: 'AI review' });
      await h.waitFor({ timeout: 30000 });
      const sec = main(page).locator('section, div').filter({ has: h }).last();
      return (await main(page).getByRole('list', { name: 'AI findings' }).count()) === 1 && (await main(page).getByText(/\d+ findings? · \d+ high risk\./).count()) >= 1 && (await main(page).getByText(DISCLAIMER).count()) >= 1 && !!sec;
    });
    await safe('LA', 'AI review panel: no dashes, never "safe to sign", 44px at 375', async () => {
      for (const r of [await noDashes(page), await neverSafe(page), await noHScroll(page), await touch(page)]) if (r !== true) return r;
      return true;
    });
    await shot(page, 'advisor-ai-review');
    await safe('LA', '"Open the full review" opens the contract read-only (no Next step)', async () => {
      await main(page).getByRole('link', { name: /Open the full review/ }).click();
      await page.waitForURL(new RegExp(`/legal/review/${nda.id}$`), { timeout: 20000 });
      await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 20000 });
      await page.waitForTimeout(1500);
      return (await main(page).getByRole('heading', { name: 'Next step' }).count()) === 0 && (await accept(page).count()) === 0;
    });
    await safe('LA', 'API refuses accept and send-to-advisor for the advisor (403)', async () => {
      const h = await apiAuth('legal_advisor');
      const a = await api(h, 'POST', `/legal/contracts/${nda.id}/accept`, {});
      const s = await api(h, 'POST', `/legal/contracts/${nda.id}/send-to-advisor`, { advisor_user_id: acct.advisor_user_id });
      return (a.status === 403 && s.status === 403) || `DIAG ${a.status}/${s.status}`;
    });
    await ctx.close();
  }

  // ---------------- denied role (mentor) ----------------
  {
    const { ctx, page } = await login(browser, 'mentor');
    await page.goto(`${FE}/legal/review/${nda.id}`);
    await safe('M', 'mentor gets the shell guard and the API refuses accept (403)', async () => {
      await page.getByText("You don't have access to this page.").first().waitFor({ timeout: 20000 });
      const a = await api(await apiAuth('mentor'), 'POST', `/legal/contracts/${nda.id}/accept`, {});
      return a.status === 403 || `DIAG ${a.status}`;
    });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 1));
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length} checks, ${results.length - fail} pass, ${fail} fail`);
})();
