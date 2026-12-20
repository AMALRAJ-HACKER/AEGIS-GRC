#!/usr/bin/env node
// Copies the pure check evaluators from the mobile repo (source of truth) into
// src/vendor/aegis-checks. Usage: npm run sync:checks  (MOBILE_REPO overrides the path)
import { copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const shared = join(process.env.MOBILE_REPO || join(root, '../aegis-grc-opencode'), 'supabase/functions/_shared');
const vendor = join(root, 'src/vendor/aegis-checks');
for (const name of readdirSync(vendor).filter((n) => n.endsWith('.ts'))) {
  copyFileSync(join(shared, name), join(vendor, name));
  console.log(`synced ${name}`);
}
