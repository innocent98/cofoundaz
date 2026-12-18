// Journal Retros + Prompts live walk: real UI (next dev :3000, the only local origin the shared API's refresh CSRF allow-list accepts) -> local API :8000 (API develop). One browser context per role.
// Usage: WALK_DIR=<dir with walk-accounts.json> node walk.cjs 1440|375   (walk-accounts.json comes from seed.py, never committed)
const { chromium } = require(process.env.PW_PATH || 'playwright');
const fs = require('fs');
const S = process.env.WALK_DIR || process.cwd();
const OUT = process.env.OUT_DIR || __dirname;
const FE = process.env.FE_URL || 'http://localhost:3000';
const API = 'http://127.0.0.1:8000/api/v1';
const acct = JSON.parse(fs.readFileSync(`${S}/walk-accounts.json`, 'utf8'));
const W = Number(process.argv[2] || 1440);
const H = W < 768 ? 812 : 900;
const TAG = `${W}-${Date.now().toString(36).slice(-4)}`; // unique milestone titles per run
const results = [];
const rec = (area, check, ok, note = '') => { results.push({ area, check, w: W, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} [${W}] ${area}: ${check}${note ? ' : ' + note : ''}`); };
const safe = async (area, check, fn) => { try { const r = await fn(); const diag = typeof r === 'string' && r.startsWith('DIAG'); rec(area, check, r !== false && !diag, typeof r === 'string' ? r : ''); } catch (e) { rec(area, check, false, String(e.message).split('\n')[0].slice(0, 180)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function apiAuth(role) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: acct[role].email, password: acct[role].password }) });
  const t = (await r.json()).data.access_token;
  const me = (await (await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${t}` } })).json()).data;
  return { Authorization: `Bearer ${t}`, 'X-Workspace-Id': me.active_workspace_id, 'content-type': 'application/json' };
}
const api = async (h, method, path, body) => {
  const r = await fetch(`${API}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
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
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const noDashes = async (page) => { const t = await page.locator('main').last().innerText(); const m = t.match(/[–—]/); return m ? `DIAG dash found near: ${t.slice(Math.max(0, t.indexOf(m[0]) - 30), t.indexOf(m[0]) + 30)}`  : true; };
async function touch(page) {
  if (W >= 768) return 'n/a at desktop';
  // Journal content (inner <main>) plus the Journal sub-tab row; the shared header (sidebar toggle, bell) is page chrome outside this change.
  const bad = await page.evaluate(() => [...document.querySelectorAll('main main button, main main a'), ...[...document.querySelectorAll('nav')].filter((n) => /Reflections/.test(n.textContent || '')).flatMap((n) => [...n.querySelectorAll('button')])]
    .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44)
    .map((e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30)));
  if (bad.length) throw new Error('under 44px: ' + bad.join(' | '));
  return true;
}
const tab = (page, name) => page.getByRole('navigation').getByRole('button', { name, exact: true });
const openJournal = async (page) => { await page.goto(`${FE}/journal`); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 30000 }); };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const F = await apiAuth('founder');
  // Fresh state for this width: two milestones completed now, through the roadmap API.
  const rm = (await api(F, 'GET', '/roadmap')).body.data;
  const phaseId = rm.phases[0].id;
  const mA = (await api(F, 'POST', '/roadmap/milestones', { phase_id: phaseId, title: `Walk ${TAG} interviews` })).body.data;
  const mB = (await api(F, 'POST', '/roadmap/milestones', { phase_id: phaseId, title: `Walk ${TAG} pricing test` })).body.data;
  await api(F, 'PATCH', `/roadmap/milestones/${mA.id}`, { status: 'done' });
  await sleep(50);
  await api(F, 'PATCH', `/roadmap/milestones/${mB.id}`, { status: 'done' });
  const offersNow = (await api(F, 'GET', '/journal/retros/offers')).body.data.offers;
  rec('setup', 'two milestones completed via PATCH status=done appear as offers (newest first)', offersNow[0]?.milestone_id === mB.id && offersNow.some((o) => o.milestone_id === mA.id), offersNow.map((o) => o.milestone_title).join(' | '));

  // ---------------- founder ----------------
  {
    const { ctx, page } = await login(browser, 'founder');
    await openJournal(page);
    await safe('tabs', 'seven tabs in order with Retros and Prompts before Privacy', async () => {
      const nav = page.getByRole('navigation').filter({ has: page.getByRole('button', { name: 'Reflections', exact: true }) }); const names = (await nav.getByRole('button').allTextContents()).map((s) => s.trim());
      const want = ['Today', 'All entries', 'Mood', 'Reflections', 'Retros', 'Prompts', 'Privacy'];
      return JSON.stringify(names.slice(-7)) === JSON.stringify(want) || `DIAG ${names.join(',')}` ;
    });
    const todayOffer = page.getByText(`Run a 5-minute retro on Walk ${TAG} pricing test?`);
    await safe('today', 'offer line shows the newest offer with Start retro and Dismiss', async () => { await todayOffer.waitFor({ timeout: 20000 }); return (await page.getByRole('button', { name: 'Start retro' }).count()) === 1; });
    await page.screenshot({ path: `${OUT}/shot-today-offer-${W}.png`, fullPage: true });
    await safe('today', 'Start retro opens the Retros tab with that milestone form open', async () => {
      await page.getByRole('button', { name: 'Start retro' }).click();
      await page.getByRole('form', { name: `Retro for Walk ${TAG} pricing test` }).waitFor({ timeout: 10000 });
      return (await page.getByRole('heading', { level: 1, name: 'Retros' }).count()) === 1;
    });
    const form = page.getByRole('form', { name: `Retro for Walk ${TAG} pricing test` });
    await safe('retro form', 'Save retro is disabled with no answer', async () => form.getByRole('button', { name: 'Save retro' }).isDisabled());
    await safe('retro form', 'three labelled fields: What worked, What didn\'t, What we\'ll change', async () => {
      for (const l of ['What worked', "What didn't", "What we'll change"]) if (!(await form.getByLabel(l).isVisible())) return false;
      return true;
    });
    await safe('retro form', 'Cancel closes the form and the offer card returns', async () => {
      await form.getByRole('button', { name: 'Cancel' }).click();
      return (await page.getByText(`Run a 5-minute retro on Walk ${TAG} pricing test?`).count()) === 1;
    });
    let created;
    await safe('retro form', 'Save retro posts the three answers (201) and the past-retro card shows them', async () => {
      await page.getByRole('button', { name: 'Start retro' }).first().click();
      await form.getByLabel('What worked').fill('Placeholder: five interviews in two days');
      await form.getByLabel("What didn't").fill('Placeholder: no pricing question');
      await form.getByLabel("What we'll change").fill('Placeholder: ask about price first');
      const resp = page.waitForResponse((r) => r.url().endsWith('/journal/retros') && r.request().method() === 'POST');
      await form.getByRole('button', { name: 'Save retro' }).click();
      const r = await resp;
      if (r.status() !== 201) return `DIAG status ${r.status()}` ;
      created = (await r.json()).data;
      const card = page.getByRole('article', { name: `Retro: Walk ${TAG} pricing test` });
      await card.waitFor({ timeout: 10000 });
      const t = await card.innerText();
      return t.includes('five interviews in two days') && t.includes('no pricing question') && t.includes('ask about price first') && /Written /.test(t);
    });
    await safe('retro form', 'the saved retro is in GET /retros with the same text and its offer is gone (API)', async () => {
      const list = (await api(F, 'GET', '/journal/retros')).body.data.retros;
      const offers = (await api(F, 'GET', '/journal/retros/offers')).body.data.offers;
      const row = list.find((r) => r.id === created?.id);
      return !!row && row.what_worked === 'Placeholder: five interviews in two days' && !offers.some((o) => o.milestone_id === mB.id);
    });
    const card = page.getByRole('article', { name: `Retro: Walk ${TAG} pricing test` });
    await safe('past retro', 'Edit opens the form prefilled; Cancel keeps the card unchanged', async () => {
      await card.getByRole('button', { name: 'Edit' }).click();
      const ef = page.getByRole('form', { name: `Retro for Walk ${TAG} pricing test` });
      const v = await ef.getByLabel('What worked').inputValue();
      await ef.getByRole('button', { name: 'Cancel' }).click();
      return v === 'Placeholder: five interviews in two days' && (await card.isVisible());
    });
    await safe('past retro', 'Edit + Save changes sends PUT (200), clears an answer, card shows "Nothing written" and "edited"', async () => {
      await card.getByRole('button', { name: 'Edit' }).click();
      const ef = page.getByRole('form', { name: `Retro for Walk ${TAG} pricing test` });
      await ef.getByLabel("What didn't").fill('');
      await ef.getByLabel('What worked').fill('Placeholder: edited answer');
      const resp = page.waitForResponse((r) => r.url().includes('/journal/retros/') && r.request().method() === 'PUT');
      await ef.getByRole('button', { name: 'Save changes' }).click();
      if ((await resp).status() !== 200) return false;
      await card.waitFor();
      const t = await card.innerText();
      const row = (await api(F, 'GET', `/journal/retros/${created.id}`)).body.data;
      return t.includes('Placeholder: edited answer') && t.includes('Nothing written') && /edited/.test(t) && row.what_didnt === '' && row.what_worked === 'Placeholder: edited answer';
    });
    await safe('past retro', 'View on roadmap links to /roadmap', async () => (await card.getByRole('link', { name: 'View on roadmap' }).getAttribute('href')) === '/roadmap');
    await safe('past retro', 'Delete asks first; Keep it keeps the retro (no DELETE sent)', async () => {
      let sent = false; const on = (r) => { if (r.method() === 'DELETE') sent = true; }; page.on('request', on);
      await card.getByRole('button', { name: 'Delete' }).click();
      const asked = await card.getByText('Delete this retro? This cannot be undone.').isVisible();
      await card.getByRole('button', { name: 'Keep it' }).click();
      page.off('request', on);
      return asked && !sent && (await card.isVisible());
    });
    await page.screenshot({ path: `${OUT}/shot-retros-${W}.png`, fullPage: true });
    await safe('layout', 'Retros tab: no horizontal page scroll', () => noHScroll(page));
    await safe('touch', 'Retros tab: buttons and links at least 44px tall at 375', () => touch(page));
    await safe('copy', 'Retros tab: no em or en dashes', () => noDashes(page));
    await safe('past retro', 'Delete retro sends DELETE (200), card goes, API 404, and the milestone is offered again', async () => {
      await card.getByRole('button', { name: 'Delete' }).click();
      const resp = page.waitForResponse((r) => r.url().includes('/journal/retros/') && r.request().method() === 'DELETE');
      await card.getByRole('button', { name: 'Delete retro' }).click();
      if ((await resp).status() !== 200) return false;
      await card.waitFor({ state: 'detached' });
      const g = await api(F, 'GET', `/journal/retros/${created.id}`);
      await page.getByText(`Run a 5-minute retro on Walk ${TAG} pricing test?`).waitFor({ timeout: 10000 });
      return g.status === 404;
    });
    await safe('retro form', '409 RETRO_EXISTS shows the API message inline (retro written elsewhere while the form was open)', async () => {
      await page.getByRole('button', { name: 'Start retro' }).first().click();
      const f2 = page.getByRole('form', { name: `Retro for Walk ${TAG} pricing test` });
      await f2.getByLabel('What worked').fill('Placeholder: second try');
      const other = await api(F, 'POST', '/journal/retros', { milestone_id: mB.id, what_worked: 'Placeholder: written in another tab', what_didnt: '', what_change: '' });
      if (other.status !== 201) return `DIAG api ${other.status}` ;
      await f2.getByRole('button', { name: 'Save retro' }).click();
      const alert = f2.getByRole('alert');
      await alert.waitFor({ timeout: 10000 });
      const t = await alert.innerText();
      await f2.getByRole('button', { name: 'Cancel' }).click();
      return t.includes('You already ran a retro for this milestone.') || `DIAG ${t}` ;
    });
    await safe('retros', 'reload: the retro written elsewhere is listed, its offer is gone', async () => {
      await openJournal(page); await tab(page, 'Retros').click();
      await page.getByRole('article', { name: `Retro: Walk ${TAG} pricing test` }).waitFor({ timeout: 15000 });
      return (await page.getByText(`Run a 5-minute retro on Walk ${TAG} pricing test?`).count()) === 0;
    });
    await safe('retros', 'Dismiss on an offer sends POST dismiss (200), it goes and stays gone after reload', async () => {
      const offerText = `Run a 5-minute retro on Walk ${TAG} interviews?`;
      await page.getByText(offerText).waitFor({ timeout: 10000 });
      const card = page.locator('div', { has: page.getByText(offerText) }).filter({ has: page.getByRole('button', { name: 'Dismiss' }) }).last();
      const resp = page.waitForResponse((r) => r.url().includes(`/journal/retros/offers/${mA.id}/dismiss`));
      await card.getByRole('button', { name: 'Dismiss' }).click();
      if ((await resp).status() !== 200) return false;
      await page.getByText(offerText).waitFor({ state: 'detached' });
      await openJournal(page); await tab(page, 'Retros').click();
      await page.getByRole('article').first().waitFor({ timeout: 15000 });
      const api2 = (await api(F, 'GET', '/journal/retros/offers')).body.data.offers;
      return (await page.getByText(offerText).count()) === 0 && !api2.some((o) => o.milestone_id === mA.id);
    });

    // Prompts
    await safe('prompts', 'Prompts tab: 20 prompts in four groups Decisions, Energy, Team, Wins (GET /prompts/library)', async () => {
      await tab(page, 'Prompts').click();
      await page.getByRole('heading', { level: 1, name: 'Prompts' }).waitFor();
      await page.getByRole('button', { name: /^Write about this:/ }).first().waitFor({ timeout: 15000 });
      const groups = await page.locator('main section h2').allInnerTexts();
      const n = await page.getByRole('button', { name: /^Write about this:/ }).count();
      return (JSON.stringify(groups) === JSON.stringify(['DECISIONS', 'ENERGY', 'TEAM', 'WINS']) || JSON.stringify(groups.map((g) => g.toUpperCase())) === JSON.stringify(['DECISIONS', 'ENERGY', 'TEAM', 'WINS'])) && n === 20 || `DIAG ${groups} ${n}` ;
    });
    for (const theme of ['Decisions', 'Energy', 'Team', 'Wins']) {
      await safe('prompts', `chip ${theme} shows only its 5 prompts, no new request`, async () => {
        let calls = 0; const on = (r) => { if (r.url().includes('/prompts/library')) calls++; }; page.on('request', on);
        await page.getByRole('group', { name: 'Filter prompts by theme' }).getByRole('button', { name: theme, exact: true }).click();
        const n = await page.getByRole('button', { name: /^Write about this:/ }).count();
        const groups = await page.locator('main section h2').allInnerTexts();
        page.off('request', on);
        return n === 5 && groups.length === 1 && groups[0].toUpperCase() === theme.toUpperCase() && calls === 0;
      });
    }
    await safe('prompts', 'chip All shows all 20 again', async () => {
      await page.getByRole('group', { name: 'Filter prompts by theme' }).getByRole('button', { name: 'All', exact: true }).click();
      return (await page.getByRole('button', { name: /^Write about this:/ }).count()) === 20;
    });
    await page.screenshot({ path: `${OUT}/shot-prompts-${W}.png`, fullPage: true });
    await safe('layout', 'Prompts tab: no horizontal page scroll', () => noHScroll(page));
    await safe('touch', 'Prompts tab: buttons at least 44px tall at 375', () => touch(page));
    await safe('copy', 'Prompts tab: no em or en dashes', () => noDashes(page));
    const chosen = 'What gave you energy today?';
    await safe('prompts', 'Write about this: switches to Today, shows that prompt, focuses the editor', async () => {
      await page.getByRole('button', { name: `Write about this: ${chosen}` }).click();
      await page.getByText(chosen).waitFor({ timeout: 10000 });
      const focused = await page.evaluate(() => document.activeElement?.id);
      return (await page.getByRole('heading', { level: 1 }).first().innerText()) !== 'Prompts' && focused === 'journal-editor-textarea' || `DIAG focus ${focused}` ;
    });
    await safe('prompts', 'Another still cycles after a chosen prompt', async () => {
      await page.getByRole('button', { name: /Another/ }).click();
      await sleep(800);
      return (await page.getByText(chosen).count()) === 0;
    });

    // Passcode lock covers both tabs
    const pass = '482913';
    await safe('lock', 'with a passcode set, Retros and Prompts API calls answer 423 without a token', async () => {
      const set = await api(F, 'PUT', '/journal/passcode', { passcode: pass });
      if (set.status !== 200) return `DIAG set ${set.status}` ;
      const a = await api(F, 'GET', '/journal/retros'); const b = await api(F, 'GET', '/journal/prompts/library'); const c = await api(F, 'GET', '/journal/retros/offers');
      return a.status === 423 && b.status === 423 && c.status === 423 || `DIAG ${a.status} ${b.status} ${c.status}` ;
    });
    await safe('lock', 'reload shows the lock screen, no Retros or Prompts tab visible', async () => {
      await page.goto(`${FE}/journal`);
      await page.getByText('This one is only yours.').waitFor({ timeout: 20000 });
      return (await page.getByRole('button', { name: 'Retros', exact: true }).count()) === 0;
    });
    await safe('lock', 'unlock, then Retros loads with the token (200)', async () => {
      await page.getByLabel('Passcode').fill(pass);
      await page.getByRole('button', { name: 'Unlock journal' }).click();
      const resp = page.waitForResponse((r) => r.url().endsWith('/journal/retros') && r.request().method() === 'GET');
      await tab(page, 'Retros').click();
      const r = await resp;
      await page.getByRole('article').first().waitFor({ timeout: 15000 });
      return r.status() === 200 && !!r.request().headers()['x-journal-token'];
    });
    await safe('lock', 'Lock journal from the Retros tab returns to the lock screen', async () => {
      await page.getByRole('button', { name: 'Lock journal' }).click();
      await page.getByText('This one is only yours.').waitFor({ timeout: 10000 });
      return true;
    });
    await safe('lock', 'unlock again: Prompts tab loads (library 200 with token)', async () => {
      await page.getByLabel('Passcode').fill(pass);
      const resp = page.waitForResponse((r) => r.url().includes('/journal/prompts/library'));
      await page.getByRole('button', { name: 'Unlock journal' }).click();
      await tab(page, 'Prompts').click();
      const r = await resp;
      await page.getByRole('button', { name: /^Write about this:/ }).first().waitFor({ timeout: 15000 });
      return r.status() === 200;
    });
    await api(F, 'DELETE', '/journal/passcode', { password: acct.founder.password }).then((r) => rec('cleanup', 'passcode removed after the lock rows (DELETE /passcode 200)', r.status === 200, String(r.status)));

    // Empty state: delete the remaining retros of this run's milestones and dismiss any remaining offers
    await safe('retros', 'empty state: with no offers and no retros the tab says "No retros yet..."', async () => {
      const offers = (await api(F, 'GET', '/journal/retros/offers')).body.data.offers;
      for (const o of offers) await api(F, 'POST', `/journal/retros/offers/${o.milestone_id}/dismiss`);
      const list = (await api(F, 'GET', '/journal/retros')).body.data.retros;
      for (const r of list) await api(F, 'DELETE', `/journal/retros/${r.id}`);
      // a deleted retro on a recent milestone is offered again; dismiss those too
      for (const o of (await api(F, 'GET', '/journal/retros/offers')).body.data.offers) await api(F, 'POST', `/journal/retros/offers/${o.milestone_id}/dismiss`);
      await openJournal(page); await tab(page, 'Retros').click();
      await page.getByText(/No retros yet\./).waitFor({ timeout: 15000 });
      await page.screenshot({ path: `${OUT}/shot-retros-empty-${W}.png`, fullPage: true });
      return true;
    });
    await safe('today', 'Today shows no offer line when there are no offers', async () => {
      await tab(page, 'Today').click();
      await sleep(500);
      return (await page.getByRole('button', { name: 'Start retro' }).count()) === 0;
    });
    await ctx.close();
  }

  // ---------------- denied roles ----------------
  for (const role of ['team_member', 'mentor']) {
    const h = await apiAuth(role);
    await safe(`denied ${role}`, 'API: GET /retros, /retros/offers, /prompts/library and POST /retros answer 403', async () => {
      const a = await api(h, 'GET', '/journal/retros'); const b = await api(h, 'GET', '/journal/retros/offers');
      const c = await api(h, 'GET', '/journal/prompts/library'); const d = await api(h, 'POST', '/journal/retros', { milestone_id: mA.id, what_worked: 'x' });
      return [a, b, c, d].every((x) => x.status === 403) || `DIAG ${a.status} ${b.status} ${c.status} ${d.status}` ;
    });
    const { ctx, page } = await login(browser, role);
    await safe(`denied ${role}`, 'UI: /journal by URL shows no Retros or Prompts tab and no retro text', async () => {
      await page.goto(`${FE}/journal`);
      await sleep(4000);
      const body = await page.locator('body').innerText();
      await page.screenshot({ path: `${OUT}/shot-denied-${role}-${W}.png`, fullPage: true });
      return (await page.getByRole('button', { name: 'Retros', exact: true }).count()) === 0 && !/retro/i.test(body) || `DIAG ${body.slice(0, 120)}` ;
    });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 1));
  const fail = results.filter((r) => !r.ok).length;
  console.log(`\n${W}: ${results.length - fail} pass, ${fail} fail`);
})();
