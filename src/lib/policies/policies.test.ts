import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { PROFILE_FIELDS, missingPlaceholders, renderTemplate, validateAnswers, type Answers } from './engine';
import { markdownToHtml } from './markdown';
import { POLICY_TEMPLATES } from './templates';

const full: Answers = {
  company_name: 'Acme Technologies Private Limited', brand_name: 'Acme', website: 'https://acme.in', address: '12 MG Road, Bengaluru 560001',
  approver_title: 'Chief Executive Officer', security_owner: 'Priya Nair, Head of Security', security_email: 'security@acme.in',
  privacy_contact_name: 'Rahul Mehta, Privacy Lead', privacy_contact_email: 'privacy@acme.in',
  cert_in_poc_name: 'Priya Nair', cert_in_poc_email: 'certin-poc@acme.in', cert_in_poc_phone: '+91 80 4000 0000',
  hosting: 'AWS Mumbai (ap-south-1)', data_categories: 'Name, email, mobile number', purposes: 'provide the service and billing',
  processors: 'AWS (hosting), Razorpay (payments)',
};

describe('renderTemplate', () => {
  it('fills values and applies defaults', () => {
    expect(renderTemplate('{{company_name}} keeps logs {{log_retention_days}} days in {{languages}}.', full))
      .toBe('Acme Technologies Private Limited keeps logs 365 days in English and Hindi.\n');
  });
  it('marks missing answers so they cannot be submitted', () => {
    const out = renderTemplate('Contact {{privacy_contact_email}}.', {});
    expect(out).toContain('[[Privacy / grievance email]]');
    expect(missingPlaceholders(out)).toEqual(['Privacy / grievance email']);
  });
  it('keeps or drops conditional blocks', () => {
    const t = 'A{{#if children}} kids{{/if}}{{#unless children}} adults{{/unless}}.';
    expect(renderTemplate(t, { children: true })).toBe('A kids.\n');
    expect(renderTemplate(t, { children: false })).toBe('A adults.\n');
  });
});

describe('validateAnswers', () => {
  it('checks emails and number limits', () => {
    expect(validateAnswers({ security_email: 'nope', log_retention_days: 30, response_days: 120 })).toEqual([
      'Security contact email: enter a valid email address.',
      'Log retention (days): at least 180.',
      'Respond to rights requests and grievances within (days): at most 90.',
    ]);
    expect(validateAnswers(full)).toEqual([]);
  });
});

describe('templates', () => {
  const sql = ['0022_complete_framework_content.sql', '0023_core_frameworks_trust.sql']
    .map((f) => readFileSync(resolve(__dirname, '../../../supabase/migrations', f), 'utf8')).join('\n');

  it('only reference controls that exist', () => {
    for (const t of POLICY_TEMPLATES) {
      for (const code of [...t.satisfies, ...t.supports]) {
        expect(sql.includes(`'${code}'`), `${t.key}: ${code}`).toBe(true);
      }
    }
  });

  it('have unique keys and only use known fields', () => {
    const keys = new Set(PROFILE_FIELDS.map((f) => f.key));
    expect(new Set(POLICY_TEMPLATES.map((t) => t.key)).size).toBe(POLICY_TEMPLATES.length);
    for (const t of POLICY_TEMPLATES) {
      for (const m of t.body.matchAll(/\{\{[#/]?(?:if |unless )?([a-z0-9_]+)\}\}/g)) {
        if (m[1] === 'if' || m[1] === 'unless') continue;
        expect(keys.has(m[1]), `${t.key}: {{${m[1]}}}`).toBe(true);
      }
    }
  });

  it('render completely when every detail is given', () => {
    for (const t of POLICY_TEMPLATES) {
      const out = renderTemplate(t.body, full);
      expect(missingPlaceholders(out), t.key).toEqual([]);
      expect(out).not.toMatch(/\{\{|\}\}/);
      expect(out.length).toBeGreaterThan(800);
    }
  });

  it('state the legal deadlines correctly', () => {
    const ir = renderTemplate(POLICY_TEMPLATES.find((t) => t.key === 'incident-response')!.body, full);
    expect(ir).toContain('within 6 hours of being noticed');
    expect(ir).toContain('Within 72 hours');
    const logs = renderTemplate(POLICY_TEMPLATES.find((t) => t.key === 'logging-monitoring')!.body, full);
    expect(logs).toContain('180 days');
    expect(logs).toContain('within Indian jurisdiction');
    expect(logs).toContain('samay1.nic.in');
    const ret = renderTemplate(POLICY_TEMPLATES.find((t) => t.key === 'data-retention')!.body, { ...full, third_schedule: true });
    expect(ret).toContain('three years');
    expect(ret).toContain('48 hours');
    expect(renderTemplate(POLICY_TEMPLATES.find((t) => t.key === 'data-retention')!.body, full)).not.toContain('Third Schedule of the DPDP Rules');
  });
});

describe('markdownToHtml', () => {
  it('renders structure and escapes HTML', () => {
    const html = markdownToHtml('# Title\n\n- one **bold**\n- two\n\n| | |\n|---|---|\n| Owner | Priya |\n\n<script>alert(1)</script> [[Missing]]');
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<li>one <strong>bold</strong></li>');
    expect(html).toContain('<th>Owner</th><td>Priya</td>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<mark>[[Missing]]</mark>');
  });
});
