import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAINS, DOMAIN_EN, FIELDS } from '../src/lib/orientationItaly/fieldRules.js';
import { recognizeDomains } from '../src/lib/orientationItaly/recommend.js';

test('recognises domains, and never guesses', () => {
  assert.deepEqual(recognizeDomains('Économie finance'), ['Économie', 'Finance et comptabilité']);
  assert.deepEqual(recognizeDomains('GENIE INFORMATIQUE'), ['Génie informatique']);
  assert.deepEqual(recognizeDomains('Computer science'), ['Informatique']);
  assert.deepEqual(recognizeDomains('Bac Math'), ['Mathématiques']);
  assert.deepEqual(recognizeDomains('Bac Économie-gestion'), ['Économie', 'Gestion et management']);
  for (const x of ['V', '', undefined, 'Licence']) assert.deepEqual(recognizeDomains(x), []);
  DOMAINS.forEach((d) => assert.deepEqual(recognizeDomains(d), [d]));
  DOMAINS.forEach((d) => assert.deepEqual(recognizeDomains(DOMAIN_EN[d]), [d]));
});

test('the degree table is complete', () => {
  assert.equal(DOMAINS.length, 35);
  assert.equal(FIELDS.length, 76);
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
  for (const f of FIELDS) {
    for (const t of [f.name.fr, f.name.en, f.about.fr, f.about.en, f.italian]) assert.ok(t, f.id);
    assert.ok(f.jobs.length, f.id);
    const links = [...f.direct, ...f.close, ...f.partial];
    assert.equal(new Set(links).size, links.length, f.id);
    links.forEach((d) => assert.ok(DOMAINS.includes(d), `${f.id}: ${d}`));
    assert.match(f.code, f.level === 'bachelor' ? /^(L-\d+|L\/SNT\d|LM-(13|41|42|46)|LMG\/01)$/ : /^(LM-(\d+|Data)|LM\/(SNT\d|SC-GIUR))$/);
  }
  for (const d of DOMAINS) {
    assert.ok(DOMAIN_EN[d], d);
    for (const level of ['bachelor', 'master']) assert.ok(FIELDS.some((f) => f.level === level && [...f.direct, ...f.close].includes(d)), `${level}: ${d}`);
  }
});
