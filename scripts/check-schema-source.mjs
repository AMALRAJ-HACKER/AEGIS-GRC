#!/usr/bin/env node
// Schema source-of-truth check (OpenSpec: schema-source-of-truth).
// 1) The web repo must not contain Supabase migrations or edge function source.
// 2) src/vendor/aegis-checks must be byte-identical to the mobile repo's
//    supabase/functions/_shared copies, when the mobile repo is available
//    (MOBILE_REPO env, default ../aegis-grc-opencode). CI checks it out.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
// Temporary: uncommitted owner work that must move to the mobile repo.
const ALLOW = ['supabase/functions/ai-assistant/', 'supabase/functions/.env.example'];

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const problems = [];
for (const file of [...walk(join(root, 'supabase/migrations')), ...walk(join(root, 'supabase/functions'))]) {
  const rel = relative(root, file);
  if (ALLOW.some((a) => rel === a || rel.startsWith(a))) continue;
  problems.push(`${rel}: Supabase migrations and functions belong in AEGIS-GRC-MOBILE/supabase/ (see supabase/README.md).`);
}
const allowed = ALLOW.filter((a) => existsSync(join(root, a)));
if (allowed.length) console.log(`Temporarily allow-listed (move to the mobile repo): ${allowed.join(', ')}`);

const mobile = process.env.MOBILE_REPO || join(root, '../aegis-grc-opencode');
const vendorDir = join(root, 'src/vendor/aegis-checks');
const sharedDir = join(mobile, 'supabase/functions/_shared');
if (existsSync(sharedDir)) {
  for (const name of readdirSync(vendorDir).filter((n) => n.endsWith('.ts'))) {
    const theirs = join(sharedDir, name);
    if (!existsSync(theirs)) problems.push(`src/vendor/aegis-checks/${name}: no longer exists in the mobile repo's _shared.`);
    else if (!readFileSync(theirs).equals(readFileSync(join(vendorDir, name)))) {
      problems.push(`src/vendor/aegis-checks/${name}: differs from the mobile repo. Run npm run sync:checks.`);
    }
  }
  console.log(`Compared vendored evaluators with ${sharedDir}.`);
} else {
  console.log(`Mobile repo not found at ${mobile}; skipped the vendored-evaluator comparison.`);
}

if (problems.length) {
  console.error(`Schema source check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('Schema source check passed.');
