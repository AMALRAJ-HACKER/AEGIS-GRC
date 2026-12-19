import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Migrations live only in the mobile repo (OpenSpec: schema-source-of-truth).
 * Tests that cross-check SQL against app code read them from there:
 * MOBILE_REPO env, else the sibling checkout ../aegis-grc-opencode.
 * A missing mobile repo is an error, not a skip: CI checks it out.
 */
export function mobileMigration(name: string): string {
  const repo = process.env.MOBILE_REPO || resolve(__dirname, '../../../aegis-grc-opencode');
  const path = resolve(repo, 'supabase/migrations', name);
  if (!existsSync(path)) {
    throw new Error(`Migration ${name} not found at ${path}. Check out AEGIS-GRC-MOBILE and set MOBILE_REPO.`);
  }
  return path;
}
