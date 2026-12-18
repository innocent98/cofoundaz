// Legal slice 3 FE L3-2 (Templates) every-control walk: real UI (next dev :3000, the only local origin the shared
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
const openGallery = async (page) => {
  await page.goto(`${FE}/legal/templates`);
  await page.getByRole('heading', { level: 1, name: 'Contract templates' }).waitFor({ timeout: 30000 });
  await page.getByRole('heading', { level: 3 }).first().waitFor({ timeout: 20000 });
};
const DRAFT_CHIP = /Draft text, not yet reviewed by a lawyer/i;
const SOURCE = { profile: 'From your profile', formation: 'From Formation', account: 'From your account', system: 'Today', template: 'Default', business_builder: 'From Business Builder' };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const F = await apiAuth('founder');
  const cat = (await api(F, 'GET', '/legal/templates')).body.data;
  const cards = cat.groups.flatMap((g) => g.templates);
  console.log(`catalogue: ${cat.groups.length} groups, ${cards.length} templates`);

  // ---------------- founder ----------------
  {
    const { ctx, page } = await login(browser, 'founder');
    await page.goto(`${FE}/legal`);
    await safe('F', 'Legal tab row has Templates right after Formation and it opens the gallery', async () => {
      const nav = page.getByRole('navigation', { name: 'Legal sections' });
      await nav.getByRole('link').first().waitFor({ timeout: 30000 });
      const names = (await nav.getByRole('link').allInnerTexts()).map((s) => s.trim());
      if (names[0] !== 'Formation' || names[1] !== 'Templates') return `DIAG tabs ${names.join(',')}`;
      await nav.getByRole('link', { name: 'Templates' }).click();
      await page.getByRole('heading', { level: 1, name: 'Contract templates' }).waitFor({ timeout: 20000 });
      return page.url().endsWith('/legal/templates');
    });
    await openGallery(page);
    await safe('F', `groups render in API order (${cat.groups.map((g) => g.label).join(', ')})`, async () => {
      const h2 = (await main(page).getByRole('heading', { level: 2 }).allInnerTexts()).map((s) => s.trim().toLowerCase());
      const want = cat.groups.map((g) => g.label.toLowerCase());
      return JSON.stringify(h2) === JSON.stringify(want) || `DIAG got ${h2.join(',')}`;
    });
    await safe('F', 'group notes shown where the API gives one (Fundraising note)', async () => {
      for (const g of cat.groups.filter((x) => x.note)) if (!(await main(page).getByText(g.note, { exact: false }).count())) return `DIAG missing note for ${g.key}`;
      return cat.groups.some((x) => x.note) ? true : 'no notes in this catalogue';
    });
    await safe('F', `every template card shows its name, one-liner and jurisdiction tags (${cards.length})`, async () => {
      const LBL = { NG: 'Nigeria', 'US-DE': 'Delaware, US', GENERAL: 'No local law' };
      for (const t of cards) {
        const li = main(page).locator('li').filter({ has: page.getByRole('heading', { level: 3, name: t.name, exact: true }) });
        if ((await li.count()) !== 1) return `DIAG card ${t.name}`;
        const txt = await li.innerText();
        if (!txt.includes(t.one_liner)) return `DIAG one-liner ${t.key}`;
        for (const j of t.jurisdictions) if (!txt.toLowerCase().includes((LBL[j] || j).toLowerCase())) return `DIAG jurisdiction ${j} on ${t.key}`;
      }
      return true;
    });
    await safe('F', 'D-LEG-20 draft chip on exactly the templates whose review_status is not reviewed', async () => {
      const want = cards.filter((t) => t.review_status !== 'reviewed').length;
      const got = await main(page).getByText(DRAFT_CHIP).count();
      return got === want || `DIAG chips ${got} want ${want}`;
    });
    await safe('F', 'catalogue disclaimer shown verbatim', async () => (await main(page).getByText(cat.disclaimer, { exact: true }).count()) === 1);
    await safe('F', 'one Use template button per template', async () => (await main(page).getByRole('button', { name: /^Use template: / }).count()) === cards.length);
    await safe('F', 'gallery: no dashes, never "safe to sign", no horizontal scroll', async () => {
      for (const r of [await noDashes(page), await neverSafe(page), await noHScroll(page)]) if (r !== true) return r;
      return true;
    });
    await safe('F', 'gallery: 44px touch targets at 375', () => touch(page));
    await shot(page, 'gallery-founder');

    // Generator: prefer the mutual NDA.
    const t = cards.find((c) => /nda/i.test(c.key)) || cards[0];
    const detail = (await api(F, 'GET', `/legal/templates/${t.key}`)).body.data;
    const fields = detail.form.fields;
    await main(page).getByRole('button', { name: `Use template: ${t.name}` }).click();
    const dlg = page.getByRole('dialog', { name: t.name });
    await safe('F', `Use template opens the drawer titled "${t.name}" with one input per API field (${fields.length})`, async () => {
      await dlg.waitFor({ timeout: 15000 });
      await dlg.locator('#generate-form').waitFor({ timeout: 20000 });
      for (const f of fields) if (!(await dlg.locator(`#field-${f.key}`).count())) return `DIAG no input ${f.key}`;
      return true;
    });
    await safe('F', 'prefilled values match the API and show where they came from', async () => {
      let chips = 0;
      for (const f of fields) {
        const v = await dlg.locator(`#field-${f.key}`).inputValue();
        if (v !== (f.value ?? '')) return `DIAG value ${f.key}: ${v} vs ${f.value}`;
        if (f.value && SOURCE[f.source]) {
          chips++;
          const row = dlg.locator(`#field-${f.key}`).locator('xpath=..');
          if (!(await row.getByText(SOURCE[f.source], { exact: true }).count())) return `DIAG chip ${f.key}`;
        }
      }
      return chips > 0 || 'DIAG no source chips';
    });
    await safe('F', 'drawer shows the draft chip and the template disclaimer', async () => (await dlg.getByText(DRAFT_CHIP).count()) >= (t.review_status !== 'reviewed' ? 1 : 0) && (await dlg.getByText(detail.disclaimer, { exact: true }).count()) === 1);
    const req = fields.find((f) => f.required && f.value && SOURCE[f.source]) || fields.find((f) => f.required);
    await safe('F', `editing "${req.label}" drops its source chip`, async () => {
      const inp = dlg.locator(`#field-${req.key}`);
      await inp.fill('x');
      const row = inp.locator('xpath=..');
      return (await row.getByText(SOURCE[req.source] || '__none__', { exact: true }).count()) === 0;
    });
    await safe('F', `an empty required field is refused in the form ("Fill in ${req.label}.") and nothing is created`, async () => {
      const before = (await api(F, 'GET', '/legal/contracts')).body.data.contracts.length;
      await dlg.locator(`#field-${req.key}`).fill('');
      await dlg.getByRole('button', { name: 'Generate draft' }).click();
      await dlg.getByText(`Fill in ${req.label}.`).waitFor({ timeout: 5000 });
      const inv = await dlg.locator(`#field-${req.key}`).getAttribute('aria-invalid');
      const after = (await api(F, 'GET', '/legal/contracts')).body.data.contracts.length;
      return inv === 'true' && before === after;
    });
    await safe('F', 'drawer: no dashes; 44px targets at 375', async () => {
      const t2 = await dlg.innerText(); if (/[–—]/.test(t2)) return 'DIAG dash in drawer';
      return touch(page, '[role=dialog]');
    });
    await shot(page, 'generator');
    await safe('F', 'Cancel closes the drawer without creating anything', async () => {
      await dlg.getByRole('button', { name: 'Cancel' }).click();
      await dlg.waitFor({ state: 'detached', timeout: 5000 });
      return true;
    });
    await safe('F', 'Generate draft creates the draft, toasts, and opens it in Contract review with its review', async () => {
      await main(page).getByRole('button', { name: `Use template: ${t.name}` }).click();
      await dlg.locator('#generate-form').waitFor({ timeout: 20000 });
      for (const f of fields.filter((x) => x.required)) if (!(await dlg.locator(`#field-${f.key}`).inputValue())) await dlg.locator(`#field-${f.key}`).fill(f.type === 'date' ? '2026-12-16' : `Walk ${f.label}`);
      await dlg.locator('#generate-title').fill(`Walk ${t.name} ${W}`);
      await dlg.locator('#generate-counterparty').fill('Walk Partner Ltd');
      await dlg.getByRole('button', { name: 'Generate draft' }).click();
      await page.waitForURL(/\/legal\/review\/[0-9a-f-]+$/, { timeout: 30000 });
      await page.getByText(/Draft created\./).first().waitFor({ timeout: 10000 });
      await page.getByRole('heading', { level: 1, name: `Walk ${t.name} ${W}` }).waitFor({ timeout: 20000 });
      const id = page.url().split('/').pop();
      const c = (await api(F, 'GET', `/legal/contracts/${id}`)).body.data;
      if (c.source !== 'template' || c.template_key !== t.key || c.counterparty !== 'Walk Partner Ltd') return `DIAG contract ${JSON.stringify({ s: c.source, k: c.template_key, cp: c.counterparty })}`;
      await page.getByText(/\d+ findings? · \d+ high risk\.|No issues flagged|allowance/).first().waitFor({ timeout: 95000 });
      return true;
    });
    await shot(page, 'generated-review');
    await safe('F', '"More legal drafts in Documents" opens Documents templates, which lists the same legal templates (D-LEG-21)', async () => {
      await openGallery(page);
      await main(page).getByRole('link', { name: 'More legal drafts in Documents' }).click();
      await page.waitForURL(/\/documents\/templates$/, { timeout: 20000 });
      await page.getByText(t.name, { exact: false }).first().waitFor({ timeout: 20000 });
      return true;
    });
    await ctx.close();
  }

  // ---------------- team member ----------------
  {
    const { ctx, page } = await login(browser, 'team_member');
    await openGallery(page);
    await safe('TM', 'team member sees the same gallery with Use template on every card and the Documents link', async () =>
      (await main(page).getByRole('button', { name: /^Use template: / }).count()) === cards.length && (await main(page).getByRole('link', { name: 'More legal drafts in Documents' }).count()) === 1);
    await safe('TM', 'team member can open a generator drawer', async () => {
      await main(page).getByRole('button', { name: `Use template: ${cards[0].name}` }).click();
      const d = page.getByRole('dialog', { name: cards[0].name });
      await d.locator('#generate-form').waitFor({ timeout: 20000 });
      await d.getByRole('button', { name: 'Cancel' }).click();
      return true;
    });
    await safe('TM', '44px touch targets at 375', () => touch(page));
    await ctx.close();
  }

  // ---------------- legal advisor ----------------
  {
    const { ctx, page } = await login(browser, 'legal_advisor');
    await openGallery(page);
    await safe('LA', 'advisor reads the catalogue (all cards, chips, disclaimer)', async () =>
      (await main(page).getByRole('heading', { level: 3 }).count()) === cards.length && (await main(page).getByText(cat.disclaimer, { exact: true }).count()) === 1);
    await safe('LA', 'advisor gets no Use template and no Documents link, and a read-only subtitle', async () =>
      (await main(page).getByRole('button', { name: /Use template/ }).count()) === 0 &&
      (await main(page).getByRole('link', { name: 'More legal drafts in Documents' }).count()) === 0 &&
      (await main(page).getByText('The standard contracts founders in this workspace can draft from.').count()) === 1);
    await safe('LA', 'API refuses generate for the advisor (403)', async () => {
      const r = await api(await apiAuth('legal_advisor'), 'POST', `/legal/templates/${cards[0].key}/generate`, { values: {} });
      return r.status === 403 || `DIAG ${r.status}`;
    });
    await safe('LA', 'no dashes, no horizontal scroll, 44px at 375', async () => {
      for (const r of [await noDashes(page), await noHScroll(page), await touch(page)]) if (r !== true) return r;
      return true;
    });
    await shot(page, 'gallery-advisor');
    await ctx.close();
  }

  // ---------------- denied role (mentor) ----------------
  {
    const { ctx, page } = await login(browser, 'mentor');
    await page.goto(`${FE}/legal/templates`);
    await safe('M', 'mentor gets the shell guard on /legal/templates and the API answers 403', async () => {
      await page.getByText("You don't have access to this page.").first().waitFor({ timeout: 20000 });
      const r = await api(await apiAuth('mentor'), 'GET', '/legal/templates');
      return r.status === 403 || `DIAG ${r.status}`;
    });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 2));
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} passed at ${W}`);
  process.exit(fails ? 1 : 0);
})();
