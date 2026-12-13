// Lead-form validation + sales-page claim checks.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { execFileSync } = require('child_process');

(async () => {
  const { validateLead } = await import(pathToFileURL(path.join(__dirname, '..', 'api', 'lead.js')).href);

  const good = { name: ' Pat Doe ', agency: 'Example Fire District', email: 'pat@example.org', elapsed_ms: 9000,
    utm: { utm_source: 'facebook', junk: 'x' } };
  const v = validateLead(good);
  assert.ok(v.ok && v.row, 'valid lead accepted');
  assert.strictEqual(v.row.name, 'Pat Doe', 'trims');
  assert.deepStrictEqual(v.row.utm, { utm_source: 'facebook' }, 'only utm_* keys kept');
  assert.strictEqual(v.row.phone, null, 'empty optional → null');
  assert.strictEqual(v.row.source, 'home');

  assert.strictEqual(validateLead({ ...good, name: '' }).ok, false, 'name required');
  assert.strictEqual(validateLead({ ...good, agency: '' }).ok, false, 'agency required');
  assert.strictEqual(validateLead({ ...good, email: 'nope' }).ok, false, 'email validated');
  assert.strictEqual(validateLead(null).ok, false, 'null body rejected');
  assert.strictEqual(validateLead([]).ok, false, 'array body rejected');
  assert.ok(validateLead({ ...good, website: 'http://spam' }).spam, 'honeypot → spam');
  assert.ok(validateLead({ ...good, elapsed_ms: 300 }).spam, 'instant submit → spam');
  assert.strictEqual(validateLead({ ...good, message: 'x'.repeat(5000) }).row.message.length, 2000, 'message capped');

  // The sales page must not drift from the product it describes.
  const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'landing.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const m = page.match(/(\d+)-dose regression suite/);
  assert.ok(m, 'page states the regression-suite size');
  const out = execFileSync(process.execPath, [path.join(__dirname, 'dose-regression.test.cjs')], { encoding: 'utf8' });
  const real = out.match(/(\d+) drug doses/);
  assert.ok(real, 'regression suite reports its dose count');
  assert.strictEqual(m[1], real[1], 'dose count on the sales page matches the regression suite');
  assert.ok(app.includes('Draw 1 mL of 2 mg/mL + 1 mL NS → push 2 mL (1 mg/mL)'),
    'the dilution example on the sales page still exists in the app');
  assert.ok(page.includes('Draw 1 mL of 2 mg/mL + 1 mL NS → push 2 mL (1 mg/mL)'), 'sales page shows that example');
  assert.ok(!/Ketamine/i.test(page), 'no ketamine example on the sales page (dilution was removed 9/2026)');
  assert.ok(app.includes('CHART_MAX = 10') && app.includes('7 * 24 * 60 * 60 * 1000'), 'worksheet retention claim (10 kept, 7 days) matches the app');

  console.log('OK — lead validation and sales-page claims match the app.');
})().catch((e) => { console.error(e); process.exit(1); });
