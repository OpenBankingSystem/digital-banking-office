// Unpacks the bank's own copy of the IIT signing library, when there is one. See vendor/iit/README.md.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendor = `${root}vendor/iit`;
const target = `${root}node_modules/euscp`;
const packages = existsSync(vendor) ? readdirSync(vendor).filter(name => /^euscp-.+\.tgz$/.test(name)) : [];

if (packages.length > 1) {
  console.error(`Keep one IIT library in vendor/iit, found: ${packages.join(', ')}`);
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });
if (packages.length === 0) {
  console.log('IIT signing library not found in vendor/iit: building without it.');
} else {
  mkdirSync(target, { recursive: true });
  execFileSync('tar', ['-xzf', `${vendor}/${packages[0]}`, '-C', target, '--strip-components=1'], { stdio: 'inherit' });
  console.log(`IIT signing library installed from ${packages[0]}.`);
}
