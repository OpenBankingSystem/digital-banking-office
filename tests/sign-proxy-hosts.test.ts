import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { nginxMap, targets } from '../scripts/sign-proxy-hosts.mjs';

const authorities = JSON.parse(readFileSync(new URL('../public/data/CAs.json', import.meta.url), 'utf8'));

test('the signing proxy reaches certificate authorities and nothing else', () => {
  const list = targets(authorities, ['https://ksp.example.ua/api/', undefined]);
  const patterns = [...nginxMap(list).matchAll(/^ {4}"~\*(.+)" \$arg_address;$/gm)].map(match => new RegExp(match[1], 'i'));
  const allowed = (address: string) => patterns.some(pattern => pattern.test(address));
  for (const authority of authorities) for (const [name, value] of Object.entries(authority)) {
    if (/address$/i.test(name) && value) assert.ok(allowed(value as string), `${name} ${value}`);
  }
  for (const address of ['http://ca.tax.gov.ua/services/ocsp/', 'ca.tax.gov.ua:80', 'https://ksp.example.ua/api/']) assert.ok(allowed(address), address);
  for (const address of ['', 'http://169.254.169.254/', 'localhost', 'obs-api-gateway:8088', '10.0.0.1', 'ca.tax.gov.ua.evil.test', 'evil.test/ca.tax.gov.ua', 'http://ca.tax.gov.ua@10.0.0.1/',
    'ca.tax.gov.ua%40evil.test', 'ca.tax.gov.ua:22', 'ca.tax.gov.ua:80@evil.test', 'caXtax.gov.ua', 'file://ca.tax.gov.ua/', 'ca.tax.gov.ua/?x=1', 'ca.tax.gov.ua\\@evil.test', 'ca.tax.gov.ua/%26address=evil'])
    assert.equal(allowed(address), false, address);
});

test('a private host cannot get into the list', () => {
  for (const address of ['http://10.0.0.1/', 'localhost', 'vault.internal', '[::1]', 'gateway']) assert.throws(() => targets([{ address }]), /Not a public host/);
});
