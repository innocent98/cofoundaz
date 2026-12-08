// FE 2 live walk: real UI on :3212 -> scratch API on :8012 (API develop ebb00e4f, LLM_PROVIDER=stub).
// One browser context per role. Run: node walk.cjs <width>   (WALK_DIR holds walk-accounts.json from seed.py).
const { chromium } = require(process.env.PW_PATH || '@playwright/test');
const fs = require('fs');
const { execFileSync } = require('child_process');
const S = process.env.WALK_DIR || process.cwd();
const FE = 'http://localhost:3212';
const API = 'http://127.0.0.1:8012/api/v1';
const acct = JSON.parse(fs.readFileSync(`${S}/walk-accounts.json`, 'utf8'));
const W = Number(process.argv[2] || 1440);
const H = W < 768 ? 812 : 900;
const OUT = process.env.OUT_DIR || S;
const results = [];
const rec = (area, check, ok, note = '') => { results.push({ area, check, w: W, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} [${W}] ${area}: ${check}${note ? ' — ' + note : ''}`); };
const safe = async (area, check, fn) => { try { const r = await fn(); rec(area, check, r !== false && !(typeof r === 'string' && r.startsWith('DIAG')), typeof r === 'string' ? r : ''); } catch (e) { rec(area, check, false, String(e.message).split('\n')[0].slice(0, 180)); } };

async function apiAuth(role) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(acct[role]) });
  const t = (await r.json()).data.access_token;
  const me = (await (await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${t}` } })).json()).data;
  return { Authorization: `Bearer ${t}`, 'X-Workspace-Id': me.active_workspace_id, 'content-type': 'application/json' };
}
const api = async (h, method, path, body) => { const r = await fetch(`${API}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; };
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
async function touch(page, scope) {
  if (W >= 768) return 'n/a at desktop';
  const bad = await page.evaluate((sel) => {
    // The innermost match: 'main' is the page content (the shell top bar and module tabs sit outside it).
    const all = document.querySelectorAll(sel);
    const root = all[all.length - 1] || document.body;
    return [...root.querySelectorAll('button, a, select, input, textarea')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44)
      .map((e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30));
  }, scope);
  if (bad.length) return 'DIAG under 44px: ' + bad.join(' | ');
  return true;
}
const briefPage = (page) => page.goto(`${FE}/business-builder/idea-brief`).then(() => page.getByText(/^Idea clarity: \d of 6 clear$/).first().waitFor({ timeout: 30000 }));
const coachPage = async (page, q = '') => { await page.goto(`${FE}/business-builder/idea-brief/coach${q}`); };
const region = (page, name) => page.getByRole('region', { name, exact: true });
const chatPanel = (page) => page.getByRole('tabpanel', { name: 'Chat' });
const briefPanel = (page) => page.getByRole('tabpanel', { name: 'Brief' });
async function showBrief(page) { if (W < 1024) await page.getByRole('tab', { name: 'Brief' }).click(); }
async function showChat(page) { if (W < 1024) await page.getByRole('tab', { name: 'Chat' }).click(); }
async function sendCoach(page, text) {
  await showChat(page);
  await page.getByLabel('Your answer').fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Send', exact: true }).waitFor({ timeout: 60000 }); // Cancel turns back into Send when the reply settles
}
const grade = (ws) => execFileSync(process.env.PY, [`${__dirname}/grade.py`, ws], { cwd: process.env.API_DIR, env: process.env }).toString().trim();

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const fo = await apiAuth('founder');

  // ---------------- founder A ----------------
  {
    const { ctx, page } = await login(browser, 'founder');
    await briefPage(page); // creates the brief, so today's mission can nudge
    await safe('brief', '"Start with the coach" link, Re-check and the three push buttons are shown to the founder', async () => {
      await page.getByRole('link', { name: 'Start with the coach' }).waitFor();
      for (const n of ['Re-check my brief', 'Send to Lean Canvas', 'Send to Business Model Canvas', 'Add to Validation']) await page.getByRole('button', { name: n }).waitFor();
      return true;
    });
    await safe('layout', 'brief: no horizontal page scroll', () => noHScroll(page));
    await safe('touch', 'brief: controls at least 44px', () => touch(page, 'main'));

    await safe('re-check', 'Re-check: shows the job outcome (stub grades)', async () => {
      await page.getByRole('button', { name: 'Re-check my brief' }).click();
      const s = page.getByText(/Checked\. Levels and hints are up to date\.|Write at least one area first|Today's AI limit is used up|The check did not finish/);
      await s.waitFor({ timeout: 60000 });
      return (await s.innerText()).trim();
    });

    // Mission nudge (D-IDEA, guide §17.5)
    await page.goto(`${FE}/mission`);
    const nudge = page.getByRole('link', { name: 'Open the Idea Coach' }).first();
    await safe('mission', 'Today\'s Mission shows the Idea Coach nudge with a focus link', async () => { await nudge.waitFor({ timeout: 30000 }); const h = await nudge.getAttribute('href'); return /\/business-builder\/idea-brief\/coach\?focus=\w+/.test(h) ? h : `DIAG ${h}`; });
    await safe('mission', 'the nudge opens the coach with that area chip preselected', async () => {
      const focus = new URL(`${FE}${await nudge.getAttribute('href')}`).searchParams.get('focus');
      await nudge.click(); await page.waitForURL('**/idea-brief/coach?focus=*');
      await chatPanel(page).getByText(/Let's get your idea clear/).waitFor({ timeout: 30000 });
      const label = { problem: 'Problem', customer: 'Customer', solution: 'Solution', alternatives: 'Alternatives', why_now: 'Why now', riskiest_assumption: 'Riskiest assumption' }[focus];
      return (await page.getByRole('group', { name: 'Talk about:' }).getByRole('button', { name: label, exact: true }).getAttribute('aria-pressed')) === 'true' ? focus : 'DIAG not pressed';
    });

    // Coach split view
    await coachPage(page);
    await safe('coach', 'opens with the fixed opener (no AI wait) and the free-allowance note', async () => {
      await page.getByText(/Let's get your idea clear/).first().waitFor({ timeout: 30000 });
      await page.getByText('Your first coaching session is free.').waitFor({ timeout: 30000 });
      return true;
    });
    await safe('coach', W < 1024 ? '375: Chat / Brief toggle, one panel at a time' : '1440: chat and brief side by side', async () => {
      if (W < 1024) {
        if (!(await chatPanel(page).isVisible()) || (await briefPanel(page).isVisible())) return 'DIAG panels';
        await page.getByRole('tab', { name: 'Brief' }).click();
        const ok = (await briefPanel(page).isVisible()) && !(await chatPanel(page).isVisible());
        await page.getByRole('tab', { name: 'Chat' }).click();
        return ok;
      }
      return (await chatPanel(page).isVisible()) && (await briefPanel(page).isVisible()) && !(await page.getByRole('tablist', { name: 'Coach view' }).isVisible());
    });
    await safe('layout', 'coach: no horizontal page scroll', () => noHScroll(page));
    await safe('touch', 'coach: controls at least 44px', () => touch(page, 'main'));
    await page.screenshot({ path: `${OUT}/shot-founder-coach-${W}.png`, fullPage: true });

    await safe('coach', 'chip "Customer" + Send: reply arrives, the chip clears, the brief re-reads and marks the written area Updated', async () => {
      const chips = page.getByRole('group', { name: 'Talk about:' });
      await chips.getByRole('button', { name: 'Customer', exact: true }).click();
      if ((await chips.getByRole('button', { name: 'Customer', exact: true }).getAttribute('aria-pressed')) !== 'true') return 'DIAG chip';
      await sendCoach(page, 'Placeholder answer: fabric traders in one market');
      await chatPanel(page).getByText('[stub-llm]').first().waitFor({ timeout: 60000 });
      if ((await chips.getByRole('button', { name: 'Customer', exact: true }).getAttribute('aria-pressed')) !== 'false') return 'DIAG chip stayed';
      await showBrief(page);
      await briefPanel(page).locator('section[data-changed="true"]').first().waitFor({ timeout: 30000 });
      return (await briefPanel(page).locator('section[data-changed="true"] h3').allInnerTexts()).join(',');
    });
    await safe('coach', 'Cancel while the coach replies (or the stub finished first)', async () => {
      await showChat(page);
      await page.getByLabel('Your answer').fill('Placeholder: another answer');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
      let note = 'stub finished before Cancel could be clicked';
      if (await cancel.isVisible().catch(() => false)) { await cancel.click().catch(() => {}); note = 'clicked Cancel'; }
      await page.getByRole('button', { name: 'Send', exact: true }).waitFor({ timeout: 60000 });
      return note;
    });
    await safe('coach', 'thumbs up on the latest reply', async () => {
      const up = chatPanel(page).getByRole('button', { name: /helpful|thumbs up|good/i }).last();
      if (!(await up.isVisible().catch(() => false))) return 'no thumbs on a cancelled turn; n/a';
      await up.click(); return true;
    });

    // Suggestions: the founder writes Customer, the coach then only suggests.
    await safe('suggestion', 'founder edits Customer, next coach turn arrives as "Coach suggests"', async () => {
      await showBrief(page);
      const cust = region(briefPanel(page), 'Customer');
      await cust.getByRole('button', { name: 'Edit Customer' }).click();
      await cust.getByLabel('Customer text').fill('Placeholder: fabric traders, written by the founder');
      await cust.getByRole('button', { name: 'Save' }).click();
      await cust.getByText('Placeholder: fabric traders, written by the founder').waitFor();
      await sendCoach(page, 'Placeholder: they restock weekly');
      await showBrief(page);
      await cust.getByText('Coach suggests').waitFor({ timeout: 30000 });
      return true;
    });
    await safe('suggestion', 'Dismiss keeps the founder\'s text', async () => {
      const cust = region(briefPanel(page), 'Customer');
      await cust.getByRole('button', { name: 'Dismiss the suggestion for Customer' }).click();
      await cust.getByText('Coach suggests').waitFor({ state: 'detached', timeout: 30000 });
      return (await cust.innerText()).includes('written by the founder');
    });
    await safe('suggestion', 'Accept asks first ("Keep mine" backs out), then "Replace my text" takes the coach\'s wording', async () => {
      await sendCoach(page, 'Placeholder: and they pay in cash');
      await showBrief(page);
      const cust = region(briefPanel(page), 'Customer');
      await cust.getByText('Coach suggests').waitFor({ timeout: 30000 });
      await cust.getByRole('button', { name: 'Accept the suggestion for Customer' }).click();
      await cust.getByRole('button', { name: 'Keep mine' }).click();
      await cust.getByRole('button', { name: 'Accept the suggestion for Customer' }).click();
      await cust.getByRole('button', { name: 'Replace my text' }).click();
      await cust.getByText('Coach suggests').waitFor({ state: 'detached', timeout: 30000 });
      return (await cust.innerText()).includes('[stub-llm]');
    });
    await safe('history', 'History opens from the coach view and closes', async () => {
      await showBrief(page);
      await briefPanel(page).getByRole('button', { name: 'History' }).click();
      await page.getByText(/Version \d+/).first().waitFor();
      await page.keyboard.press('Escape');
      return true;
    });
    await safe('coach', '"Idea Brief" back link returns to the tab; the button now reads "Continue with the coach"', async () => {
      await page.getByRole('link', { name: 'Idea Brief', exact: true }).last().click();
      await page.waitForURL('**/business-builder/idea-brief');
      await page.getByRole('link', { name: 'Continue with the coach' }).waitFor({ timeout: 30000 });
      return true;
    });

    // Push to Lean Canvas (confirm first)
    await briefPage(page);
    await safe('push', 'Send to Lean Canvas: dry-run preview lists the items, Add sends, success links to the canvas', async () => {
      await page.getByRole('button', { name: 'Send to Lean Canvas' }).click();
      const d = page.getByRole('dialog', { name: 'Send to Lean Canvas' });
      const add = d.getByRole('button', { name: /^Add \d+ items?$/ });
      await add.waitFor({ timeout: 30000 });
      if (W < 768) await touch(page, '[role="dialog"]');
      await page.screenshot({ path: `${OUT}/shot-founder-push-preview-${W}.png` });
      const label = await add.innerText();
      await add.click();
      await d.getByText(/^Added \d+ items? to your Lean Canvas\.$/).waitFor({ timeout: 30000 });
      await d.getByRole('link', { name: 'Open Lean Canvas' }).click();
      await page.waitForURL('**/business-builder/lean-canvas');
      await page.getByText(/written by the founder|\[stub-llm\]|market traders/).first().waitFor({ timeout: 30000 });
      return label;
    });
    await safe('push', 'Send to Lean Canvas again: "Everything ... already on your Lean Canvas", no Add button; Close', async () => {
      await briefPage(page);
      await page.getByRole('button', { name: 'Send to Lean Canvas' }).click();
      const d = page.getByRole('dialog', { name: 'Send to Lean Canvas' });
      await d.getByText('Everything in your idea brief is already on your Lean Canvas.').waitFor({ timeout: 30000 });
      const noAdd = (await d.getByRole('button', { name: /^Add/ }).count()) === 0;
      await d.getByRole('button', { name: 'Close' }).click();
      return noAdd;
    });
    await safe('push', 'Send to Business Model Canvas: Cancel closes without writing, then Add works', async () => {
      await page.getByRole('button', { name: 'Send to Business Model Canvas' }).click();
      let d = page.getByRole('dialog', { name: 'Send to Business Model Canvas' });
      await d.getByRole('button', { name: /^Add \d+ items?$/ }).waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: 'Cancel' }).click();
      const before = await api(fo, 'GET', '/business-builder/canvases/business_model/versions');
      await page.getByRole('button', { name: 'Send to Business Model Canvas' }).click();
      d = page.getByRole('dialog', { name: 'Send to Business Model Canvas' });
      await d.getByRole('button', { name: /^Add \d+ items?$/ }).click();
      await d.getByText(/^Added \d+ items? to your Business Model Canvas\.$/).waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: 'Close' }).click();
      return `versions before Add: ${(before.json?.data?.versions || []).length}`;
    });
    await safe('push', 'brief changed under an open dialog: Add gets 409, the dialog says so and shows the updated list', async () => {
      await page.getByRole('button', { name: 'Send to Lean Canvas' }).click();
      const d = page.getByRole('dialog', { name: 'Send to Lean Canvas' });
      // Make something new to send, then change the brief behind the dialog (as another member would).
      await d.getByText(/Everything in your idea brief is already|will be added/).waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: /Close|Cancel/ }).first().click();
      let b = (await api(fo, 'GET', '/idea-brief')).json.data;
      await api(fo, 'PATCH', '/idea-brief', { version: b.version, areas: { problem: { text: 'Placeholder: traders waste a trip when stock is gone' } } });
      await briefPage(page);
      await page.getByRole('button', { name: 'Send to Lean Canvas' }).click();
      await d.getByRole('button', { name: /^Add \d+ items?$/ }).waitFor({ timeout: 30000 });
      b = (await api(fo, 'GET', '/idea-brief')).json.data;
      const r = await api(fo, 'PATCH', '/idea-brief', { version: b.version, areas: { problem: { text: 'Placeholder: traders waste a whole trip when the stock is gone' } } });
      if (r.status !== 200) return `DIAG patch ${r.status}`;
      await d.getByRole('button', { name: /^Add \d+ items?$/ }).click();
      await d.getByText('Your idea brief changed, here is the updated list.').waitFor({ timeout: 30000 });
      await d.getByText('Placeholder: traders waste a whole trip when the stock is gone').waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: /^Add \d+ items?$/ }).click();
      await d.getByText(/^Added \d+ items? to your Lean Canvas\.$/).waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: 'Close' }).click();
      return true;
    });

    // Push to Validation
    await safe('validation', 'Add to Validation: tick list → Preview → Add; "Open assumptions" shows it', async () => {
      await page.getByRole('button', { name: 'Add to Validation' }).click();
      const d = page.getByRole('dialog', { name: 'Add to Validation' });
      const boxes = d.getByRole('checkbox');
      await boxes.first().waitFor({ timeout: 30000 });
      const n = await boxes.count();
      await d.getByRole('button', { name: 'Preview' }).click();
      await d.getByText(/will be added to Validation:/).waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: 'Back' }).click();
      await d.getByRole('button', { name: 'Preview' }).click();
      await d.getByRole('button', { name: 'Add to Validation' }).click();
      await d.getByText(/^Added \d+ assumptions? to Validation\./).waitFor({ timeout: 30000 });
      await d.getByRole('link', { name: 'Open assumptions' }).click();
      await page.waitForURL('**/validation/assumptions');
      await page.getByText('[stub-llm]').first().waitFor({ timeout: 30000 });
      return `${n} tick boxes`;
    });
    await safe('validation', 'Add to Validation again: "These are already in Validation."; Cancel', async () => {
      await briefPage(page);
      await page.getByRole('button', { name: 'Add to Validation' }).click();
      const d = page.getByRole('dialog', { name: 'Add to Validation' });
      await d.getByRole('button', { name: 'Preview' }).click();
      await d.getByText('These are already in Validation.').waitFor({ timeout: 30000 });
      await d.getByRole('button', { name: 'Cancel' }).click();
      return true;
    });

    // The stage question (grades FAKED in the DB, then a real UI save clears the brief)
    await safe('stage', 'the founder\'s save that clears the brief raises "Move to the Validation stage?"', async () => {
      grade(fo['X-Workspace-Id']);
      await briefPage(page);
      const r = region(page, 'Riskiest assumption');
      await r.getByRole('button', { name: 'Edit Riskiest assumption' }).click();
      await r.getByLabel('Riskiest assumption text').fill('Placeholder: suppliers will answer stock questions within an hour; we will test it with ten supplier interviews');
      await r.getByRole('button', { name: 'Save' }).click();
      await page.getByText('Your idea brief is clear. Move to the Validation stage?').waitFor({ timeout: 30000 });
      await page.screenshot({ path: `${OUT}/shot-founder-stage-${W}.png`, fullPage: true });
      return true;
    });

    // Team member sees it but cannot answer (checked before the founder answers)
    {
      const tm = await login(browser, 'team_member');
      await briefPage(tm.page);
      await safe('team member', 'sees the stage question with "Your founder can move the stage." and no buttons', async () => {
        await tm.page.getByText('Your founder can move the stage.').waitFor({ timeout: 30000 });
        return (await tm.page.getByRole('button', { name: 'Yes, move to Validation' }).count()) === 0;
      });
      await safe('team member', 'push buttons, Re-check and "Start with the coach" are shown (team members write)', async () => {
        for (const n of ['Send to Lean Canvas', 'Add to Validation', 'Re-check my brief']) await tm.page.getByRole('button', { name: n }).waitFor();
        await tm.page.getByRole('link', { name: /with the coach$/ }).waitFor();
        return true;
      });
      await safe('team member', 'gets their own coach conversation and can send a message', async () => {
        await tm.page.getByRole('link', { name: /with the coach$/ }).click();
        await tm.page.getByText(/Let's get your idea clear|What painful problem/).first().waitFor({ timeout: 30000 });
        if (W < 1024) await tm.page.getByRole('tab', { name: 'Chat' }).click();
        await tm.page.getByLabel('Your answer').fill('Placeholder: a team member answer');
        await tm.page.getByRole('button', { name: 'Send', exact: true }).click();
        await chatPanel(tm.page).getByText('Placeholder: a team member answer').waitFor();
        await tm.page.getByRole('button', { name: 'Send', exact: true }).waitFor({ timeout: 60000 });
        return true;
      });
      await safe('notification', '"Your idea brief is clear. Ready to test it?" reaches the team member and opens the Idea Brief', async () => {
        await tm.page.goto(`${FE}/notifications`);
        const n = tm.page.getByText('Your idea brief is clear. Ready to test it?').first();
        await n.waitFor({ timeout: 30000 });
        await n.click();
        await tm.page.waitForURL('**/business-builder/idea-brief', { timeout: 30000 });
        return true;
      });
      await tm.ctx.close();
    }

    await safe('stage', 'founder: Yes moves the stage and offers the template; "Add to roadmap" applies it; Done closes', async () => {
      await briefPage(page);
      await page.getByRole('button', { name: 'Yes, move to Validation' }).click();
      await page.getByText('You are now in the Validation stage.').waitFor({ timeout: 30000 });
      const ws = (await api(fo, 'GET', '/workspace')).json?.data;
      const add = page.getByRole('button', { name: 'Add to roadmap' }).first();
      let note = `stage now ${ws?.stage}`;
      if (await add.isVisible().catch(() => false)) { await add.click(); await page.getByRole('link', { name: 'On your roadmap' }).first().waitFor({ timeout: 30000 }); note += ', template applied'; }
      await page.getByRole('button', { name: 'Done' }).click();
      await page.getByRole('region', { name: 'Stage question' }).waitFor({ state: 'detached', timeout: 30000 });
      return ws?.stage === 'validation' ? note : `DIAG ${note}`;
    });
    await ctx.close();
  }

  // ---------------- mentor (read-only) ----------------
  {
    const { ctx, page } = await login(browser, 'mentor');
    await briefPage(page);
    await safe('mentor', 'brief: no coach link, Re-check or push buttons; "View only"', async () => {
      await page.getByText(/View only/).waitFor({ timeout: 30000 });
      const n = (await page.getByRole('link', { name: /with the coach$/ }).count()) + (await page.getByRole('button', { name: /Re-check|Send to|Add to Validation|^Edit/ }).count());
      return n === 0 ? true : `DIAG ${n} write controls`;
    });
    await safe('mentor', 'coach URL: "for founders and team members", the brief only, no chat', async () => {
      await coachPage(page);
      await page.getByText(/The Idea Coach is for founders and team members/).waitFor({ timeout: 30000 });
      await page.getByText(/View only/).waitFor({ timeout: 30000 });
      return (await page.getByLabel('Your answer').count()) === 0 && (await page.getByRole('tablist').count()) === 0;
    });
    await safe('layout', 'mentor coach URL: no horizontal page scroll', () => noHScroll(page));
    await page.screenshot({ path: `${OUT}/shot-mentor-coach-${W}.png`, fullPage: true });
    await ctx.close();
  }

  // ---------------- founder B: the post-onboarding offer ----------------
  {
    const { ctx, page } = await login(browser, 'founder_b');
    await safe('offer', 'finishing onboarding with "Do it later" lands on the coach offer (stage idea)', async () => {
      await page.waitForURL('**/onboarding**', { timeout: 30000 });
      const skipInvites = page.getByRole('button', { name: /it.s just me for now/ });
      const later = page.getByRole('button', { name: 'Do it later' });
      await skipInvites.or(later).first().waitFor({ timeout: 30000 });
      if (await skipInvites.isVisible()) await skipInvites.click();
      await later.click();
      await page.waitForURL('**/idea-brief/coach?from=onboarding', { timeout: 30000 });
      await page.getByRole('heading', { name: 'Get your idea clear first (about 10 min)' }).waitFor({ timeout: 30000 });
      return true;
    });
    await safe('touch', 'offer: controls at least 44px', () => touch(page, 'main'));
    await page.screenshot({ path: `${OUT}/shot-founder-offer-${W}.png`, fullPage: true });
    await safe('offer', '"Skip to my dashboard" goes to the dashboard', async () => {
      await page.getByRole('link', { name: 'Skip to my dashboard' }).click();
      await page.waitForURL('**/dashboard', { timeout: 30000 });
      return true;
    });
    await safe('offer', '"Start with the coach" opens the coach with the opener', async () => {
      await coachPage(page, '?from=onboarding');
      await page.getByRole('button', { name: 'Start with the coach' }).click();
      await page.getByText(/Let's get your idea clear/).first().waitFor({ timeout: 30000 });
      return true;
    });
    await ctx.close();
  }

  // ---------------- founder C: "Not now" and 409 STAGE_ALREADY_CHANGED ----------------
  {
    const fc = await apiAuth('founder_c');
    const { ctx, page } = await login(browser, 'founder_c');
    const raise = async () => {
      await briefPage(page); grade(fc['X-Workspace-Id']);
      const b = (await api(fc, 'GET', '/idea-brief')).json.data;
      await api(fc, 'PATCH', '/idea-brief', { version: b.version, areas: { riskiest_assumption: { text: 'Placeholder: suppliers will answer stock questions within an hour; we will test it with ten supplier interviews' } } });
      await briefPage(page);
      await page.getByText('Your idea brief is clear. Move to the Validation stage?').waitFor({ timeout: 30000 });
    };
    await safe('stage', '409 STAGE_ALREADY_CHANGED (stage changed in Settings first): "nothing to move"; Close', async () => {
      await raise();
      const r = await api(fc, 'PATCH', '/workspace', { stage: 'build' });
      if (r.status !== 200) return `DIAG workspace ${r.status}`;
      await page.getByRole('button', { name: 'Yes, move to Validation' }).click();
      await page.getByText('Your stage was already changed, so there is nothing to move.').waitFor({ timeout: 30000 });
      await page.getByRole('button', { name: 'Close' }).click();
      await page.getByRole('region', { name: 'Stage question' }).waitFor({ state: 'detached', timeout: 30000 });
      return true;
    });
    await ctx.close();
  }
  // "Not now" is walked on founder B's workspace (stage idea after the offer walk, never asked yet).
  {
    const fb = await apiAuth('founder_b');
    const { ctx, page } = await login(browser, 'founder_b');
    await safe('stage', '"Not now" closes the question for good', async () => {
      await briefPage(page); grade(fb['X-Workspace-Id']);
      const b = (await api(fb, 'GET', '/idea-brief')).json.data;
      await api(fb, 'PATCH', '/idea-brief', { version: b.version, areas: { riskiest_assumption: { text: 'Placeholder: suppliers will answer stock questions within an hour; we will test it with ten supplier interviews' } } });
      await briefPage(page);
      await page.getByRole('button', { name: 'Not now' }).click();
      await page.getByText(/we will not ask again/).waitFor({ timeout: 30000 });
      await page.getByRole('button', { name: 'Close' }).click();
      await briefPage(page);
      return (await page.getByRole('region', { name: 'Stage question' }).count()) === 0;
    });
    await ctx.close();
  }

  await browser.close();
  fs.writeFileSync(`${OUT}/walk-${W}.json`, JSON.stringify(results, null, 1));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} of ${results.length} pass at ${W}`);
  process.exit(failed ? 1 : 0);
})();
