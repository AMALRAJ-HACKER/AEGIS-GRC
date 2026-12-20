#!/usr/bin/env node
// Dependency audit gate (OpenSpec: ci-quality-gates).
// Fails on any high/critical advisory that is not accepted in audit-allowlist.json
// with a reason and an expiry date that has not passed.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const LEVELS = new Set(['high', 'critical']);
const today = new Date().toISOString().slice(0, 10);

let raw;
try {
  raw = execSync('npm audit --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch (err) {
  raw = err.stdout; // npm audit exits non-zero when it finds anything
}
const report = JSON.parse(raw || '{}');
const allow = JSON.parse(readFileSync(new URL('../audit-allowlist.json', import.meta.url), 'utf8')).accepted ?? [];

const accepted = new Map();
const expired = [];
for (const entry of allow) {
  if (!entry.id || !entry.reason || !entry.expires) {
    console.error(`audit-allowlist.json: entry ${JSON.stringify(entry)} needs id, reason and expires.`);
    process.exit(2);
  }
  if (entry.expires < today) expired.push(entry);
  else accepted.set(String(entry.id), entry);
}

const blocking = [];
const suppressed = [];
for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vuln.via ?? []) {
    if (typeof via !== 'object' || !LEVELS.has(via.severity)) continue;
    const id = String(via.source);
    const line = `${via.severity.padEnd(8)} ${pkg} ${id} ${via.title} ${via.url ?? ''}`;
    (accepted.has(id) ? suppressed : blocking).push(line);
  }
}

if (suppressed.length) {
  console.log(`Accepted (see audit-allowlist.json):\n  ${[...new Set(suppressed)].join('\n  ')}`);
}
if (expired.length) {
  console.log(`Expired acceptances (no longer suppress): ${expired.map((e) => `${e.id} (${e.expires})`).join(', ')}`);
}
if (blocking.length) {
  console.error(`\nBlocking high/critical advisories:\n  ${[...new Set(blocking)].join('\n  ')}`);
  console.error('\nFix them, or add a triaged entry with a reason and expiry to audit-allowlist.json.');
  process.exit(1);
}
console.log('Audit gate passed: no unaccepted high or critical advisories.');
