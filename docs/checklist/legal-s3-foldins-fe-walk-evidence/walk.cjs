// Legal FE L3-4 (fold-ins) every-control walk: real UI (next dev :3000) -> shared local API :8000 (API develop,
// migration 0116). One browser context per role. Entity card on /legal, filing owner picker + owner filter,
// linked documents, and the legal.compliance.assigned notification.
// Usage: WALK_DIR=<dir with walk-accounts.json from seed.py> PW_PATH=<worktree>/node_modules/playwright node walk.cjs 1440|375
// Run 1440 first: it adds the company details and the owned filing the 375 run then reuses or re-creates.
const { chromium } = require(process.env.PW_PATH || 'playwright');
const fs = require('fs');
const S = process.env.WALK_DIR || process.cwd();
const OUT = process.env.OUT_DIR || __dirname;
const FE = process.env.FE_URL || 'http://localhost:3000';
const API = 'http://127.0.0.1:8000/api/v1';
const acct = JSON.parse(fs.readFileSync(`${S}/walk-accounts.json`, 'utf8'));
const W = Number(process.argv[2] || 1440);
const H = W < 768 ? 812 : 900;
const RUN = process.env.WALK_RUN || (W < 768 ? 'phone' : 'desk');
const results = [];
const rec = (role, check, ok, note = '') => { results.push({ role, check, w: W, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} [${W}] ${role}: ${check}${note ? ' : ' + note : ''}`); };
const safe = async (role, check, fn) => { try { const r = await fn(); const diag = typeof r === 'string' && r.startsWith('DIAG'); rec(role, check, r !== false && !diag, typeof r === 'string' ? r : ''); } catch (e) { rec(role, check, false, String(e.message).split('\n')[0].slice(0, 200)); } };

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
const noDashes = async (scope) => { const t = await scope.innerText(); const m = t.match(/[–—]/); return m ? `DIAG dash near: ${t.slice(Math.max(0, t.indexOf(m[0]) - 30), t.indexOf(m[0]) + 30)}` : true; };
async function touch(page, scope = 'main main') {
  if (W >= 768) return 'n/a at desktop';
  const bad = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} button, ${sel} a, ${sel} select, ${sel} input:not([type=file]):not(.sr-only), nav[aria-label="Legal sections"] a, [role=dialog] button, [role=dialog] a, [role=dialog] select, [role=dialog] input:not([type=file]):not(.sr-only)`)]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44 && e.type !== 'checkbox')
    .map((e) => `${(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30)}(${Math.round(e.getBoundingClientRect().height)})`), scope);
  return bad.length ? 'DIAG under 44px: ' + [...new Set(bad)].join(' | ') : true;
}
const layoutOk = async (page) => { const t = await touch(page); if (t !== true && t !== 'n/a at desktop') return t; const d = await noDashes(page.locator('body')); if (d !== true) return d; return noHScroll(page); };
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${W}.png`, fullPage: true });
const toast = (page, text) => page.getByText(text).first().waitFor({ timeout: 15000 }).then(() => true);
const card = (page) => page.locator('section[aria-labelledby="entity-card-title"]');
const openLegal = async (page) => { await page.goto(`${FE}/legal`); await page.getByRole('heading', { level: 1, name: 'Get the foundation right' }).waitFor({ timeout: 30000 }); };
const openCompliance = async (page, q = '') => { await page.goto(`${FE}/legal/compliance${q}`); await page.getByRole('heading', { level: 1, name: 'Compliance calendar' }).waitFor({ timeout: 30000 }); await page.getByLabel('Owner', { exact: true }).waitFor({ timeout: 20000 }); };
/** The filing rows actually on screen: phone cards below md, table rows above. */
const rows = (page) => (W < 768 ? page.getByRole('list', { name: 'Filings' }).getByRole('listitem') : page.locator('table tbody tr'));
const row = (page, title) => rows(page).filter({ hasText: title }).first();
const today = new Date().toISOString().slice(0, 10);
const thisMonthDay = (d) => `${today.slice(0, 8)}${String(d).padStart(2, '0')}`;
const FILING = `Annual return ${RUN}`;
const PAYE = `PAYE remittance ${RUN}`;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const F = await apiAuth('founder');

  // ---------------- founder ----------------
  {
    const { ctx, page } = await login(browser, 'founder');
    await openLegal(page);
    const c = card(page);
    // The 375 run starts from the card the 1440 run saved: reset to empty is not possible (no DELETE), so it edits.
    await c.getByRole('button', { name: /^(Add company details|Edit details)$/ }).waitFor({ timeout: 30000 });
    const empty = (await c.getByRole('button', { name: 'Add company details' }).count()) > 0;
    await safe('F', `entity card shows on /legal ${empty ? 'empty, with "Add company details"' : 'with the saved details and "Edit details"'}`, async () => {
      await c.waitFor({ timeout: 20000 });
      return (await c.getByRole('heading', { name: 'Company details' }).isVisible()) && (empty || (await c.getByRole('button', { name: 'Edit details' }).isVisible()));
    });
    await shot(page, 'entity-card-before');
    await c.getByRole('button', { name: empty ? 'Add company details' : 'Edit details' }).click();
    await safe('F', 'form lists the API jurisdictions and all eight entity types, never hard-coded', async () => {
      const j = await c.getByLabel('Jurisdiction').locator('option').allTextContents();
      const t = await c.getByLabel('Entity type').locator('option').allTextContents();
      return (JSON.stringify(j) === JSON.stringify(['Nigeria', 'Delaware, USA']) && t.length === 8 && t.includes('Incorporated trustees')) || `DIAG ${j} / ${t.length}`;
    });
    await safe('F', 'blank name is refused in the form: "Enter the company\'s registered name."', async () => {
      await c.getByLabel('Company name').fill('   ');
      await c.getByRole('button', { name: 'Save details' }).click();
      return c.getByText("Enter the company's registered name.").isVisible();
    });
    await safe('F', 'a future formation date is refused: "The formation date can\'t be in the future."', async () => {
      await c.getByLabel('Company name').fill('Placeholder Startup Ltd');
      await c.getByLabel('Formed on (optional)').fill('2099-01-01');
      await c.getByRole('button', { name: 'Save details' }).click();
      return c.getByText("The formation date can't be in the future.").isVisible();
    });
    await safe('F', 'touch targets 44px, no dashes, no horizontal scroll (entity form open)', () => layoutOk(page));
    await shot(page, 'entity-form');
    await safe('F', 'Cancel closes the form and saves nothing', async () => {
      await c.getByRole('button', { name: 'Cancel' }).click();
      return (await c.getByRole('button', { name: 'Save details' }).count()) === 0;
    });
    await safe('F', 'save all five fields: toast "Company details saved." and the card shows them', async () => {
      await c.getByRole('button', { name: empty ? 'Add company details' : 'Edit details' }).click();
      await c.getByLabel('Company name').fill('Placeholder Startup Ltd');
      await c.getByLabel('Entity type').selectOption('private_limited');
      await c.getByLabel('Jurisdiction').selectOption('NG');
      await c.getByLabel('Registration number (optional)').fill('RC 0000000');
      await c.getByLabel('Formed on (optional)').fill('2025-03-14');
      await c.getByRole('button', { name: 'Save details' }).click();
      await toast(page, 'Company details saved.');
      const t = await c.innerText();
      return ['Placeholder Startup Ltd', 'Private limited company', 'Nigeria', 'RC 0000000', '14 Mar 2025'].every((s) => t.includes(s)) || `DIAG ${t}`;
    });
    await safe('F', 'edit and clear the registration number: PUT clears it, the card says "Not added", the API agrees', async () => {
      await c.getByRole('button', { name: 'Edit details' }).click();
      await c.getByLabel('Registration number (optional)').fill('');
      await c.getByRole('button', { name: 'Save details' }).click();
      await toast(page, 'Company details saved.');
      await c.getByText('Not added').first().waitFor();
      const g = await api(F, 'GET', '/legal/entity');
      return (g.body.data.entity.reg_no === null && g.body.data.entity.formed_on === '2025-03-14') || `DIAG ${JSON.stringify(g.body.data.entity)}`;
    });
    await safe('F', 'the card survives a reload', async () => { await openLegal(page); await card(page).getByText('Placeholder Startup Ltd').waitFor({ timeout: 20000 }); return true; });
    await shot(page, 'entity-card-saved');
    await safe('F', 'touch targets 44px, no dashes, no horizontal scroll (/legal with the card)', () => layoutOk(page));

    // -------- compliance: owners --------
    await openCompliance(page);
    await safe('F', 'a filing whose owner left reads "Former member"', async () => (await row(page, PAYE).innerText()).includes('Former member'));
    await page.getByRole('button', { name: 'Add filing' }).first().click();
    let d = page.getByRole('dialog', { name: 'Add filing' });
    await safe('F', 'owner picker lists founders and team members only (no advisor, mentor or leaver)', async () => {
      const sel = d.getByLabel('Owner (optional)');
      await page.waitForFunction(() => !document.querySelector('#filing-owner')?.disabled);
      const o = await sel.locator('option').allTextContents();
      return JSON.stringify(o) === JSON.stringify(['No owner', 'Placeholder Founder', 'Placeholder Teammate']) || `DIAG ${o}`;
    });
    await safe('F', 'touch targets 44px, no dashes (Add filing drawer)', () => layoutOk(page));
    await shot(page, 'add-filing-owner');
    await safe('F', `add "${FILING}" owned by the team member: toast, row shows the owner`, async () => {
      await d.getByLabel('Filing').fill(FILING);
      await d.getByLabel('Authority (optional)').fill('CAC');
      await d.getByLabel('Due date').fill(thisMonthDay(28));
      await d.getByLabel('Owner (optional)').selectOption({ label: 'Placeholder Teammate' });
      await d.getByRole('button', { name: 'Save filing' }).click();
      await toast(page, 'Filing added.');
      await row(page, FILING).waitFor();
      return (await row(page, FILING).innerText()).includes('Placeholder Teammate');
    });
    await safe('F', 'edit the Former member filing: hint says to pick a new owner; pick the founder and save', async () => {
      await row(page, PAYE).getByRole('button', { name: `Edit ${PAYE}` }).click();
      d = page.getByRole('dialog', { name: 'Edit filing' });
      await page.waitForFunction(() => !document.querySelector('#filing-owner')?.disabled);
      const hint = await d.getByText(/Pick a new owner/).isVisible();
      const cur = await d.getByLabel('Owner (optional)').locator('option:checked').textContent();
      await d.getByLabel('Owner (optional)').selectOption({ label: 'Placeholder Founder' });
      await d.getByRole('button', { name: 'Save changes' }).click();
      await toast(page, 'Filing updated.');
      await page.waitForTimeout(500);
      return (hint && cur === 'Former member' && (await row(page, PAYE).innerText()).includes('Placeholder Founder')) || `DIAG hint=${hint} cur=${cur}`;
    });
    const sel = page.getByLabel('Owner', { exact: true });
    await safe('F', 'owner filter: Assigned to me shows only the founder\'s filings (server ?owner_id=)', async () => {
      const req = page.waitForRequest((r) => r.url().includes(`owner_id=${acct.founder.user_id}`));
      await sel.selectOption({ label: 'Assigned to me' });
      await req;
      await page.waitForTimeout(800);
      const t = (await rows(page).allInnerTexts()).join('|');
      return (t.includes(PAYE) && !t.includes(FILING)) || `DIAG ${t.slice(0, 200)}`;
    });
    await safe('F', 'owner filter: the team member shows only their filing', async () => {
      await sel.selectOption({ label: 'Placeholder Teammate' });
      await page.waitForTimeout(1200);
      const t = (await rows(page).allInnerTexts()).join('|');
      return (t.includes(FILING) && !t.includes(PAYE)) || `DIAG ${t.slice(0, 200)}`;
    });
    await safe('F', 'owner filter: Everyone brings every filing back', async () => {
      await sel.selectOption({ label: 'Everyone' });
      await page.waitForTimeout(1200);
      const t = (await rows(page).allInnerTexts()).join('|');
      return (t.includes(FILING) && t.includes(PAYE)) || 'DIAG';
    });
    await safe('F', 'touch targets 44px, no dashes, no horizontal scroll (Compliance with owners)', () => layoutOk(page));
    await shot(page, 'compliance-owners');

    // -------- compliance: linked documents --------
    await safe('F', 'Documents opens "Linked documents": empty note, picker lists the document and the scanned file', async () => {
      await row(page, FILING).getByRole('button', { name: `Linked documents for ${FILING}` }).click();
      d = page.getByRole('dialog', { name: 'Linked documents' });
      await d.getByText('No documents linked yet.').waitFor();
      await page.waitForFunction(() => !document.querySelector('#link-target')?.disabled, null, { timeout: 15000 });
      const o = await d.getByLabel('Add from Documents').locator('option').allTextContents();
      return (o.includes('Board resolution') && o.includes('cac-form-7.pdf')) || `DIAG ${o}`;
    });
    await safe('F', 'Link with nothing chosen stays disabled', async () => d.getByRole('button', { name: 'Link', exact: true }).isDisabled());
    await safe('F', 'link the document, then the file: both listed, and no longer offered', async () => {
      await d.getByLabel('Add from Documents').selectOption({ label: 'Board resolution' });
      await d.getByRole('button', { name: 'Link', exact: true }).click();
      await d.getByRole('list', { name: 'Linked documents' }).getByText('Board resolution').waitFor();
      await d.getByLabel('Add from Documents').selectOption({ label: 'cac-form-7.pdf' });
      await d.getByRole('button', { name: 'Link', exact: true }).click();
      await d.getByRole('list', { name: 'Linked documents' }).getByText('cac-form-7.pdf').waitFor();
      const o = await d.getByLabel('Add from Documents').locator('option').allTextContents();
      return (!o.includes('Board resolution') && !o.includes('cac-form-7.pdf')) || `DIAG ${o}`;
    });
    await safe('F', 'touch targets 44px, no dashes (Linked documents drawer)', () => layoutOk(page));
    await shot(page, 'links-drawer');
    await safe('F', 'Remove the file: gone from the list; Done closes; the row reads "Documents (1)" and "1 linked document"', async () => {
      await d.getByRole('button', { name: 'Remove cac-form-7.pdf' }).click();
      await d.getByText('cac-form-7.pdf').first().waitFor({ state: 'detached' }).catch(() => {});
      const listed = await d.getByRole('list', { name: 'Linked documents' }).innerText();
      await d.getByRole('button', { name: 'Done' }).click();
      const t = await row(page, FILING).innerText();
      return (!listed.includes('cac-form-7.pdf') && t.includes('Documents (1)') && t.includes('1 linked document')) || `DIAG ${listed} / ${t}`;
    });
    await safe('F', 'calendar detail drawer shows the owner and the linked document as a link into Documents', async () => {
      await page.getByRole('button', { name: 'Calendar' }).click();
      await page.getByRole('button', { name: new RegExp(`^${FILING},`) }).first().click();
      d = page.getByRole('dialog', { name: FILING });
      const t = await d.innerText();
      const href = await d.getByRole('link', { name: 'Board resolution' }).getAttribute('href');
      return (t.includes('Placeholder Teammate') && /^\/documents\//.test(href || '')) || `DIAG ${href}`;
    });
    await safe('F', 'touch targets 44px, no dashes (detail drawer)', () => layoutOk(page));
    await shot(page, 'detail-drawer');
    await ctx.close();
  }

  // ---------------- team member ----------------
  {
    const { ctx, page } = await login(browser, 'team_member');
    await safe('TM', 'the bell carries "You now own the filing: ..." and it opens the filing on Compliance, highlighted', async () => {
      const title = `You now own the filing: ${FILING}`;
      if (W >= 768) {
        await page.getByRole('button', { name: 'Toggle notifications' }).first().click();
      } else {
        await page.goto(`${FE}/notifications`);
      }
      await page.getByText(title).first().waitFor({ timeout: 20000 });
      await shot(page, 'tm-notification');
      await page.getByText(title).first().click();
      await page.waitForURL(/\/legal\/compliance\?item=/, { timeout: 20000 });
      await page.getByRole('heading', { level: 1, name: 'Compliance calendar' }).waitFor();
      await page.waitForTimeout(1000);
      const cls = await row(page, FILING).getAttribute('class');
      return (cls || '').includes('bg-accent-100') || `DIAG ${cls}`;
    });
    await safe('TM', 'Assigned to me shows the team member\'s own filing', async () => {
      await page.getByLabel('Owner', { exact: true }).selectOption({ label: 'Assigned to me' });
      await page.waitForTimeout(1200);
      const t = (await rows(page).allInnerTexts()).join('|');
      return (t.includes(FILING) && !t.includes(PAYE)) || `DIAG ${t.slice(0, 200)}`;
    });
    await safe('TM', 'team member edits the entity card (adds a registration number) and it saves', async () => {
      await openLegal(page);
      const c = card(page);
      await c.getByRole('button', { name: 'Edit details' }).click();
      await c.getByLabel('Registration number (optional)').fill(`RC 000000${W === 375 ? 2 : 1}`);
      await c.getByRole('button', { name: 'Save details' }).click();
      await toast(page, 'Company details saved.');
      return c.getByText(`RC 000000${W === 375 ? 2 : 1}`).isVisible();
    });
    await safe('TM', 'team member has Documents on a filing and can open the linked documents drawer', async () => {
      await openCompliance(page);
      await row(page, FILING).getByRole('button', { name: `Linked documents for ${FILING}` }).click();
      const d = page.getByRole('dialog', { name: 'Linked documents' });
      await d.getByRole('list', { name: 'Linked documents' }).getByText('Board resolution').waitFor();
      await d.getByRole('button', { name: 'Done' }).click();
      return true;
    });
    await safe('TM', 'touch targets 44px, no dashes, no horizontal scroll (Compliance)', () => layoutOk(page));
    await ctx.close();
  }

  // ---------------- legal advisor ----------------
  {
    const { ctx, page } = await login(browser, 'legal_advisor');
    await openLegal(page);
    await safe('LA', 'advisor reads the entity card, with no Edit or Add control', async () => {
      const c = card(page);
      await c.getByText('Placeholder Startup Ltd').waitFor({ timeout: 20000 });
      return (await c.getByRole('button').count()) === 0;
    });
    await shot(page, 'la-entity');
    await safe('LA', 'the API refuses the advisor a save (403)', async () => {
      const r = await api(await apiAuth('legal_advisor'), 'PUT', '/legal/entity', { jurisdiction: 'NG', entity_type: 'other', name: 'X' });
      return r.status === 403 || `DIAG ${r.status}`;
    });
    await openCompliance(page);
    await safe('LA', 'advisor sees owners and "1 linked document", but no Add filing, Edit or Documents control', async () => {
      const t = await row(page, FILING).innerText();
      const writes = await page.getByRole('button', { name: /^(Add filing|Linked documents for|Edit )/ }).count();
      return (t.includes('Placeholder Teammate') && t.includes('1 linked document') && writes === 0) || `DIAG writes=${writes} ${t}`;
    });
    await safe('LA', 'owner filter offers Everyone and owners seen on filings, no "Assigned to me"', async () => {
      const o = await page.getByLabel('Owner', { exact: true }).locator('option').allTextContents();
      return (o[0] === 'Everyone' && !o.includes('Assigned to me') && o.includes('Placeholder Teammate')) || `DIAG ${o}`;
    });
    await safe('LA', 'calendar detail drawer shows the link count, never the document name', async () => {
      await page.getByRole('button', { name: 'Calendar' }).click();
      await page.getByRole('button', { name: new RegExp(`^${FILING},`) }).first().click();
      const d = page.getByRole('dialog', { name: FILING });
      const t = await d.innerText();
      return (t.includes('1 linked document') && !t.includes('Board resolution')) || `DIAG ${t}`;
    });
    await safe('LA', 'the API refuses the advisor a link (403)', async () => {
      const items = (await api(await apiAuth('legal_advisor'), 'GET', '/legal/compliance-items')).body.data.compliance_items;
      const r = await api(await apiAuth('legal_advisor'), 'POST', `/legal/compliance-items/${items[0].id}/links`, { document_id: items[0].id });
      return r.status === 403 || `DIAG ${r.status}`;
    });
    await safe('LA', 'touch targets 44px, no dashes, no horizontal scroll (detail drawer)', () => layoutOk(page));
    await shot(page, 'la-detail');
    await ctx.close();
  }

  // ---------------- denied role (mentor) ----------------
  {
    const { ctx, page } = await login(browser, 'mentor');
    await page.goto(`${FE}/legal`);
    await safe('M', 'mentor gets the shell guard on /legal, no company details card, and the API 403s the entity', async () => {
      await page.getByText("You don't have access to this page.").first().waitFor({ timeout: 20000 });
      const cardCount = await page.getByRole('heading', { name: 'Company details' }).count();
      const r = await api(await apiAuth('mentor'), 'GET', '/legal/entity');
      return (cardCount === 0 && r.status === 403) || `DIAG card=${cardCount} ${r.status}`;
    });
    await shot(page, 'mentor-denied');
    await ctx.close();
  }

  // ---------------- other workspace founder ----------------
  {
    const { ctx, page } = await login(browser, 'other_founder');
    await openLegal(page);
    await safe('X', 'another workspace sees its own entity card (empty or its own), never the first workspace\'s', async () => {
      const c = card(page);
      await c.waitFor({ timeout: 20000 });
      return !(await c.innerText()).includes('Placeholder Startup Ltd');
    });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 1));
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length} checks, ${results.length - fail} pass, ${fail} fail`);
})();
