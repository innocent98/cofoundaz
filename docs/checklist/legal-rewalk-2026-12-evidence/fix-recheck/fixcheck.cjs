// Live re-check of PR #314 on next dev: (1) save two IP assets back to back and change the Type filter while the
// second save is still in flight; the list must end filtered. (2) at 375 the advisor request card link is 44px.
const { chromium } = require(process.env.PW_PATH);
const acct = require('./walk/walk-accounts.json');
const tag = 'fx' + Date.now() % 10000;
async function login(b, w) {
  const p = await (await b.newContext({ viewport: { width: w, height: w < 768 ? 812 : 900 } })).newPage();
  await p.goto('http://localhost:3000/login');
  await p.getByPlaceholder('you@startup.com').fill(acct.founder.email);
  await p.getByPlaceholder('••••••••').fill(acct.founder.password);
  await p.getByRole('button', { name: /^(sign in|log in)/i }).first().click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  return p;
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  let p = await login(b, 1440);
  await p.goto('http://localhost:3000/legal/ip');
  await p.locator('table tbody tr').first().waitFor();
  for (const [type, name] of [['trademark', `Mark ${tag}`], ['patent', `Patent ${tag}`]]) {
    await p.getByRole('button', { name: 'Add asset' }).first().click();
    const d = p.getByRole('dialog', { name: 'Add IP asset' });
    await d.getByLabel('Asset type').selectOption(type);
    await d.getByLabel('Asset name or mark').fill(name);
    await d.getByLabel('Jurisdiction').fill('USA');
    await d.getByRole('button', { name: 'Save IP asset' }).click();
    if (type === 'trademark') await p.locator('table tbody tr').filter({ hasText: name }).waitFor();
  }
  // Immediately, while the patent save and its reload are in flight.
  await p.getByLabel('Filter by type').selectOption('patent');
  await p.waitForTimeout(3000);
  const rows = await p.locator('table tbody tr').allInnerTexts();
  const ok1 = rows.length > 0 && rows.every((r) => r.startsWith('Patent'));
  console.log(ok1 ? 'PASS' : 'FAIL', 'IP filter stays filtered after a late save:', rows.map((r) => r.split('\t').slice(0, 2).join(' ')).join(' | '));
  p = await login(b, 375);
  await p.goto('http://localhost:3000/legal/requests');
  const links = p.getByRole('list', { name: 'Advisor requests' }).getByRole('link');
  await links.first().waitFor();
  const hs = await links.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  console.log(hs.every((h) => h >= 44) ? 'PASS' : 'FAIL', 'request card links at 375 are 44px+:', [...new Set(hs)].join(','));
  await b.close();
})();
