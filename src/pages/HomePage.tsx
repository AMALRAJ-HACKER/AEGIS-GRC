import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  FileText,
  Database,
  Users,
  Globe,
  Mail,
  Phone,
  Lock,
  ArrowRight,
  CheckCircle2,
  Building2,
  Scale,
  Landmark,
  HeartPulse,
  Cpu,
  Briefcase,
  MessageCircle,
} from 'lucide-react';
import { AegisMark } from '@/components/brand/AegisMark';
import { Button } from '@/components/ui/Button';
import { Badge, type Tone } from '@/components/ui/Badge';
import { ComplianceRing } from '@/components/ui/Charts';
import { AnimatedNumber } from '@/components/motion/AnimatedNumber';
import { ExpandableCard } from '@/components/motion/ExpandableCard';
import { MorphIcon } from '@/components/motion/MorphIcon';
import { EdgeDrawer } from '@/components/motion/SlideDirection';
import { TabIndicator } from '@/components/motion/TabIndicator';

const NAV_LINKS = [
  { label: 'Platform', href: '#platform' },
  { label: 'Industries', href: '#industries' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Frameworks', href: '#frameworks' },
  { label: 'FAQ', href: '#faq' },
];

const SECTORS = [
  { label: 'Financial Services', icon: Landmark },
  { label: 'Healthcare', icon: HeartPulse },
  { label: 'Enterprise SaaS', icon: Cpu },
  { label: 'Legal & Professional', icon: Briefcase },
  { label: 'Public Sector', icon: Building2 },
  { label: 'Manufacturing', icon: Scale },
];

const STATS = [
  {
    to: 295,
    suffix: '',
    label: 'Regulatory instruments mapped',
    hint: 'GDPR · NIS2 · DORA · ISO 27001 · SOC 2 · HIPAA',
  },
  {
    to: 18236,
    suffix: '',
    label: 'Verbatim source citations',
    hint: 'Every obligation traceable to the clause',
  },
  {
    to: 34,
    suffix: '+',
    label: 'Jurisdictions covered',
    hint: 'One unified control architecture',
  },
  {
    to: 87,
    suffix: '%',
    label: 'Average audit readiness',
    hint: 'Across active customer programmes',
  },
];

const PROBLEM_ITEMS = [
  {
    code: '01',
    icon: ShieldAlert,
    title: 'Generated, not grounded',
    body: 'Most compliance AI generates answers from a model’s memory. A hallucinated control or invented citation reads fine — until an auditor checks it against the law.',
  },
  {
    code: '02',
    icon: FileText,
    title: 'Manual everything',
    body: 'Filling forms, hunting evidence across internal systems, hand-mapping what connects to what. Busywork that consumes compliance teams and drifts out of date within weeks.',
  },
  {
    code: '03',
    icon: Lock,
    title: 'Access you can’t take back',
    body: 'Every tool wants deep, standing read-access into your stack — and now its agents roaming it too. The exact third-party exposure security teams are told to shut down.',
  },
  {
    code: '04',
    icon: Globe,
    title: 'Framework sprawl',
    body: 'Each new regulation means new mappings, new evidence and new assessments. Teams spend months per framework while the regulatory landscape keeps expanding.',
  },
];

const CAPABILITY_ITEMS = [
  {
    id: 'deterministic',
    icon: CheckCircle2,
    title: 'Deterministic, not generative',
    subtitle: 'Built by AI, grounded in law',
    summary:
      'Every requirement maps directly to cited regulatory clauses so auditors trace every pass, fail, or exception back to primary text.',
    items: ['Verbatim source citations', 'Reproducible & explainable evaluations', '18,236 source citations indexed'],
  },
  {
    id: 'chat',
    icon: MessageCircle,
    title: 'Works in your chat',
    subtitle: 'Any MCP-capable assistant',
    summary:
      'Connect the workspace to MCP-capable engineering or security workflows without ripping out existing developer habits.',
    items: ['Guided onboarding in chat', 'Any MCP-capable assistant', 'Runs cleanly from CLI or headless agents'],
  },
  {
    id: 'perimeter',
    icon: Database,
    title: 'Your systems stay yours',
    subtitle: 'Automation without standing exposure',
    summary:
      'Collect read-only snapshots and cryptographic SHA-256 verification artifacts inside your control boundary rather than handing over permanent keys.',
    items: ['Designed for no standing access', 'Findings & hashes, not raw secrets', 'Runs under your human approvals'],
  },
  {
    id: 'managed',
    icon: Users,
    title: 'Managed expertise',
    subtitle: 'Your extended team',
    summary:
      'Pair deterministic checks and agent triage with qualified compliance analysts when preparing for external audits.',
    items: ['Compliance analysts in the loop', 'Continuous regulatory monitoring', 'Audit evidence pack preparation'],
  },
];

const STEPS = [
  {
    step: '01',
    day: 'Day 1',
    title: 'Map the organization — SoA generated automatically',
    body: 'Define your business reality: systems, processes, data flows and structure. AEGIS auto-generates your Statement of Applicability across every relevant framework — the document most teams spend weeks building manually.',
    chips: ['Systems', 'Processes', 'Data', 'Teams', 'Vendors', 'Assets'],
  },
  {
    step: '02',
    day: 'Day 2–3',
    title: 'See exactly what applies',
    body: 'AEGIS maps applicable regulations to your specific context using three-tier risk scoring: inherent risk, control effectiveness and residual exposure. No guessing which controls matter for which entity.',
    chips: ['GDPR · Applies', 'SOC 2 · Applies', 'HIPAA · N/A', 'NIS2 · Applies'],
  },
  {
    step: '03',
    day: 'Week 1',
    title: 'Understand your exposure',
    body: 'A prioritized view of gaps and risks across all frameworks simultaneously. Remediation ranked by business impact, not just compliance severity — so leadership knows where to act first.',
    chips: ['73% Score', '2 Critical', '5 High', '12 Medium'],
  },
  {
    step: '04',
    day: 'Ongoing',
    title: 'Take action — and stay current',
    body: 'Continuous monitoring with automated evidence collection, remediation tracking and regulatory change alerts. Your posture updates as the business changes, not once a year.',
    chips: ['Update access policies', 'Enforce branch protection', 'Review vendor DPAs'],
  },
];

const FRAMEWORKS = [
  { name: 'GDPR', desc: 'EU Data Protection', meta: '99 articles · 173 recitals' },
  { name: 'NIS2', desc: 'EU Cybersecurity', meta: '46 articles · 11 annexes' },
  { name: 'DORA', desc: 'Digital Operations', meta: '64 articles · 2 annexes' },
  { name: 'ISO 27001', desc: 'Info Security', meta: '93 controls · 4 themes' },
  { name: 'SOC 2', desc: 'Trust Services', meta: '5 trust criteria · 61 points' },
  { name: 'HIPAA', desc: 'Healthcare', meta: '54 standards · 75 specifications' },
  { name: 'PCI DSS', desc: 'Payment Card', meta: '12 requirements · 264 sub-controls' },
  { name: '+ Custom', desc: 'Your standards, mapped', meta: 'Cross-framework control mapping' },
];

const FAQS: Array<[string, string]> = [
  [
    'How does AEGIS GRC differ from traditional compliance tools?',
    'Traditional tools are built for auditors, not for the people running security programmes. AEGIS pairs a deterministic, source-cited compliance engine with your own agents running inside your perimeter — every obligation traces to a verbatim citation from the source regulation.',
  ],
  [
    'What regulatory frameworks does AEGIS support?',
    'GDPR, NIS2, DORA, ISO 27001, SOC 2, HIPAA, PCI DSS and custom standards — 295 regulatory instruments across 34+ jurisdictions, unified through a single control architecture.',
  ],
  [
    'How long does it take to get started?',
    'AEGIS compresses months of compliance work into days. Day 1 maps your organisation and auto-generates your Statement of Applicability; within a week you have a prioritised gap and risk view, then continuous monitoring keeps you current.',
  ],
  [
    'Does AEGIS include managed compliance services?',
    'Yes. Software alone doesn’t solve compliance. AEGIS pairs the platform with regulatory experts — compliance analysts who know your landscape, scoped to regulatory monitoring, assessment support and audit preparation.',
  ],
  [
    'How does cross-framework compliance work?',
    'Cross-framework control mapping lets you implement once and satisfy many. Map controls across GDPR, NIS2, DORA, ISO 27001, SOC 2 and HIPAA without redundant assessments or vendor migration.',
  ],
  [
    'Is AEGIS suitable for multi-entity organizations?',
    'Yes. AEGIS supports multi-tenant workspaces, consolidated dashboards and parent-funded billing, so you can manage every entity or client from one platform.',
  ],
];

const COMPARISON_ROWS = [
  {
    label: 'The engine',
    other: 'Generates answers from a model’s memory',
    aegis: 'Deterministic: every claim traces to verbatim source law',
  },
  {
    label: 'Whose agent',
    other: 'Their agents run across your systems',
    aegis: 'Designed so your own agents run under your own controls',
  },
  {
    label: 'Access',
    other: 'Standing, credentialed read-access to your stack',
    aegis: 'Designed so we hold no credentials to your systems',
  },
  {
    label: 'The labor',
    other: 'You still fill forms and chase evidence',
    aegis: 'Your agent discovers assets, evidence and posture',
  },
  {
    label: 'In front of an auditor',
    other: 'A fluent answer you have to trust',
    aegis: 'A source-cited record you can open and read',
  },
  {
    label: 'Lock-in',
    other: 'One vendor’s agent, one black box',
    aegis: 'Any MCP client, Claude Code or your own',
  },
];

const OVERVIEW_ROWS: Array<{ f: string; d: string; s: string; tone: Tone }> = [
  { f: 'GDPR', d: 'Data Protection', s: '87%', tone: 'warning' },
  { f: 'NIS2', d: 'Supply Chain Security', s: 'Compliant', tone: 'success' },
  { f: 'DORA', d: 'ICT Risk Management', s: '92%', tone: 'info' },
  { f: 'ISO 27001', d: 'Access Control', s: 'Compliant', tone: 'success' },
];

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeCap, setActiveCap] = useState('deterministic');
  const navigate = useNavigate();

  const activeCapability = CAPABILITY_ITEMS.find((c) => c.id === activeCap) ?? CAPABILITY_ITEMS[0];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2.5 focus-ring">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-navy/15 bg-navy text-white">
              <AegisMark size={18} />
            </span>
            <span className="font-display text-lg font-medium tracking-tight text-navy">AEGIS GRC</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-ink-secondary lg:flex">
            {NAV_LINKS.map((n) => (
              <a
                key={n.label}
                href={n.href}
                className="transition-colors hover:text-navy focus-ring"
              >
                {n.label}
              </a>
            ))}
            <Link to="/login" className="font-semibold text-navy transition-colors hover:text-accent focus-ring">
              Sign in
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => navigate('/signup')}
            >
              Book Briefing
            </Button>
            <Button size="sm" onClick={() => navigate('/signup')}>
              Get Started <ArrowRight size={14} />
            </Button>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="rounded-lg border border-line bg-surface p-2 text-navy hover:bg-surface-subtle lg:hidden focus-ring"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            >
              <MorphIcon pair="menu-close" active={menuOpen} size={18} />
            </button>
          </div>
        </div>
      </header>

      <EdgeDrawer open={menuOpen} onClose={() => setMenuOpen(false)} edge="left" className="w-72 p-6 lg:hidden">
        <div className="flex items-center justify-between border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy text-white">
              <AegisMark size={17} />
            </span>
            <span className="font-display text-base font-medium text-navy">AEGIS GRC</span>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="rounded-lg p-1.5 text-ink-secondary hover:bg-surface-subtle focus-ring"
            aria-label="Close navigation"
          >
            <MorphIcon pair="menu-close" active size={18} />
          </button>
        </div>
        <nav className="mt-6 space-y-3 text-sm font-medium text-ink-secondary">
          {NAV_LINKS.map((n) => (
            <a
              key={n.label}
              href={n.href}
              onClick={() => setMenuOpen(false)}
              className="block py-1.5 transition-colors hover:text-navy"
            >
              {n.label}
            </a>
          ))}
          <div className="border-t border-line pt-4 flex flex-col gap-2">
            <Button variant="secondary" size="sm" onClick={() => { setMenuOpen(false); navigate('/login'); }}>
              Sign in
            </Button>
            <Button size="sm" onClick={() => { setMenuOpen(false); navigate('/signup'); }}>
              Get Started
            </Button>
          </div>
        </nav>
      </EdgeDrawer>

      <main>
        {/* Asymmetric Hero */}
        <section className="relative border-b border-line hairline-grid">
          <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
            <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-12">
              <div className="lg:col-span-7">
                <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                  Deterministic GRC · Built for the boardroom
                </p>
                <h1 className="mt-4 font-display text-4xl font-medium leading-[1.08] tracking-tight text-navy sm:text-5xl lg:text-[3.5rem]">
                  Board-ready compliance.{' '}
                  <span className="text-accent">Backed by source law.</span>
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
                  Every obligation traces to a verbatim citation from the source regulation — not a model’s
                  memory. AEGIS gives leadership a defensible view of regulatory exposure while your own agents
                  do the manual work inside your perimeter.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Button className="px-5 py-2.5" onClick={() => navigate('/signup')}>
                    Book a Regulatory Mapping <ArrowRight size={16} />
                  </Button>
                  <Button
                    variant="secondary"
                    className="px-5 py-2.5"
                    onClick={() => document.getElementById('platform')?.scrollIntoView({ behavior: 'smooth' })}
                  >
                    See the Platform
                  </Button>
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-medium text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-emerald" /> Deterministic check engine
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Scale size={14} className="text-navy" /> 34+ jurisdictions
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Lock size={14} className="text-accent" /> SHA-256 verifiable packs
                  </span>
                </div>
              </div>

              {/* Architectural Ledger Preview */}
              <div className="lg:col-span-5">
                <div className="relative overflow-hidden rounded-hero border border-line bg-surface-subtle/60 p-1">
                  <div className="hero-material relative overflow-hidden p-5 sm:p-6">
                    <AegisMark
                      size={180}
                      className="pointer-events-none absolute -right-8 -top-8 text-accent opacity-[0.12] blur-[18px]"
                    />
                    <div className="relative flex items-center justify-between border-b border-line pb-4">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                          Compliance Overview
                        </p>
                        <p className="mt-1 font-display text-4xl font-light tracking-tight text-navy tabular-nums">
                          <AnimatedNumber value={87} suffix="%" animateOnMount />
                        </p>
                        <p className="text-xs text-ink-secondary">
                          <span className="font-mono font-medium text-navy">6</span> active frameworks · 327 controls
                        </p>
                      </div>
                      <ComplianceRing score={87} size={76} strokeWidth={7} />
                    </div>

                    <div className="relative mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
                      {OVERVIEW_ROWS.map((row) => (
                        <div key={row.f} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                          <div>
                            <p className="font-mono text-xs font-semibold text-navy">{row.f}</p>
                            <p className="text-[11px] text-ink-muted">{row.d}</p>
                          </div>
                          <Badge label={row.s} tone={row.tone} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Regulated Industries Strip */}
        <section id="industries" className="scroll-mt-20 border-b border-line bg-surface">
          <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:px-8">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
              Built for regulated enterprises
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2">
              {SECTORS.map((sector) => {
                const Icon = sector.icon;
                return (
                  <span
                    key={sector.label}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary"
                  >
                    <Icon size={14} className="text-ink-muted" /> {sector.label}
                  </span>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quiet Stats Strip */}
        <section className="border-b border-line bg-canvas py-10">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              {STATS.map((s) => (
                <div key={s.label} className="p-5 sm:p-6">
                  <p className="font-display text-3xl font-normal tracking-tight text-navy tabular-nums sm:text-4xl">
                    <AnimatedNumber value={s.to} suffix={s.suffix} animateOnMount />
                  </p>
                  <p className="mt-2 text-sm font-semibold text-navy">{s.label}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{s.hint}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Why Compliance Breaks — Architectural Numbered Ledger */}
        <section className="border-b border-line bg-surface py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                Why compliance breaks
              </p>
              <h2 className="mt-2.5 font-display text-3xl font-medium tracking-tight text-navy sm:text-4xl">
                Four reasons today’s compliance stack fails the board
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                AI that generates answers you can’t defend, manual work that never ends, standing third-party
                access, and framework sprawl. Automating it with someone else’s agents just adds a fifth.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 divide-y divide-line overflow-hidden rounded-card border border-line bg-canvas/40 md:grid-cols-2 md:divide-x md:divide-y">
              {PROBLEM_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.code} className="p-6 sm:p-8">
                    <div className="flex items-center justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-navy">
                        <Icon size={17} strokeWidth={1.75} />
                      </span>
                      <span className="font-mono text-xs font-semibold text-ink-muted">{item.code}</span>
                    </div>
                    <h3 className="mt-4 font-display text-xl font-medium text-navy">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{item.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Platform Capabilities — Tabbed Deep Dive */}
        <section id="platform" className="scroll-mt-20 border-b border-line bg-canvas py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                The platform
              </p>
              <h2 className="mt-2.5 font-display text-3xl font-medium tracking-tight text-navy sm:text-4xl">
                Your agents do the work. Our engine keeps it honest.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-ink-secondary">
                A deterministic compliance engine you can put in front of an auditor — opened to your own
                agents and designed so the manual work happens inside your perimeter.
              </p>
            </div>

            <div className="mt-10 space-y-6">
              <TabIndicator
                tabs={CAPABILITY_ITEMS.map((c) => ({ id: c.id, label: c.title }))}
                active={activeCap}
                onChange={setActiveCap}
                variant="pill"
                ariaLabel="Platform capabilities"
              />

              <div className="grid gap-6 overflow-hidden rounded-card border border-line bg-surface p-6 sm:p-8 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent/25 bg-accent-light text-accent-dark">
                      <activeCapability.icon size={18} />
                    </span>
                    <div>
                      <h3 className="font-display text-2xl font-medium text-navy">{activeCapability.title}</h3>
                      <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
                        {activeCapability.subtitle}
                      </p>
                    </div>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-ink-secondary">{activeCapability.summary}</p>
                </div>

                <div className="border-t border-line pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Included guarantees
                  </p>
                  <ul className="mt-3 divide-y divide-line">
                    {activeCapability.items.map((item) => (
                      <li key={item} className="flex items-center gap-2.5 py-2.5 text-sm font-medium text-navy">
                        <CheckCircle2 size={15} className="shrink-0 text-emerald" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="scroll-mt-20 border-b border-line bg-surface py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                How it works
              </p>
              <h2 className="mt-2.5 font-display text-3xl font-medium tracking-tight text-navy sm:text-4xl">
                From complexity to clarity in four steps
              </h2>
            </div>

            <div className="mt-10 divide-y divide-line overflow-hidden rounded-card border border-line bg-canvas/40">
              {STEPS.map((step) => (
                <div key={step.step} className="grid gap-4 p-6 lg:grid-cols-12 lg:items-center lg:gap-8">
                  <div className="flex items-center gap-3 lg:col-span-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy font-mono text-xs font-semibold text-white">
                      {step.step}
                    </span>
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-accent">
                      {step.day}
                    </span>
                  </div>
                  <div className="lg:col-span-6">
                    <h3 className="font-display text-lg font-medium text-navy">{step.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{step.body}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 lg:col-span-3 lg:justify-end">
                    {step.chips.map((chip) => (
                      <span
                        key={chip}
                        className="rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-navy"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Frameworks Table/Catalog */}
        <section id="frameworks" className="scroll-mt-20 border-b border-line bg-canvas py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                Framework coverage
              </p>
              <h2 className="mt-2.5 font-display text-3xl font-medium tracking-tight text-navy sm:text-4xl">
                295 instruments. 34 jurisdictions. One architecture.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
              {FRAMEWORKS.map((fw) => (
                <div key={fw.name} className="bg-surface p-5">
                  <div className="font-display text-xl font-medium text-navy">{fw.name}</div>
                  <div className="mt-1 text-xs font-medium text-ink-secondary">{fw.desc}</div>
                  <div className="mt-3 font-mono text-[11px] text-ink-muted">{fw.meta}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Comparison */}
        <section className="border-b border-line bg-surface py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                The difference
              </p>
              <h2 className="mt-2.5 font-display text-3xl font-medium tracking-tight text-navy sm:text-4xl">
                Whose boundary the agent runs in matters
              </h2>
            </div>

            <div className="mt-10 overflow-x-auto rounded-card border border-line bg-surface">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle/60">
                    <th className="px-5 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted" />
                    <th className="px-5 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Other “agentic” GRC
                    </th>
                    <th className="px-5 py-3.5 font-mono text-xs font-semibold uppercase tracking-wider text-accent-dark">
                      AEGIS
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="px-5 py-4 text-sm font-semibold text-navy">{row.label}</td>
                      <td className="px-5 py-4 text-sm text-ink-secondary">{row.other}</td>
                      <td className="bg-accent-light/30 px-5 py-4 text-sm font-medium text-navy">
                        {row.aegis}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* FAQ using ExpandableCard */}
        <section id="faq" className="scroll-mt-20 border-b border-line bg-canvas py-16 lg:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">Questions</p>
              <h2 className="mt-2.5 font-display text-3xl font-medium tracking-tight text-navy sm:text-4xl">
                Frequently asked questions
              </h2>
            </div>

            <div className="mt-10 max-w-3xl space-y-2.5">
              {FAQS.map(([question, answer], i) => (
                <ExpandableCard
                  key={question}
                  defaultExpanded={i === 0}
                  accessibilityLabel={question}
                  header={<span className="text-sm font-semibold text-navy">{question}</span>}
                >
                  <p className="text-sm leading-relaxed text-ink-secondary">{answer}</p>
                </ExpandableCard>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="bg-surface py-14 lg:py-16">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-6 rounded-hero border border-line bg-surface-subtle/60 p-8 lg:flex-row lg:items-center lg:p-10">
              <div className="max-w-xl">
                <p className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-accent">
                  Executive briefing
                </p>
                <h2 className="mt-2 font-display text-3xl font-medium tracking-tight text-navy">
                  See your real regulatory exposure in days, not quarters.
                </h2>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button className="px-5 py-2.5" onClick={() => navigate('/signup')}>
                  Book a Mapping Session <ArrowRight size={16} />
                </Button>
                <Button variant="secondary" className="px-5 py-2.5" onClick={() => navigate('/login')}>
                  Workspace Sign In
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas py-10">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-navy text-white">
              <AegisMark size={15} />
            </span>
            <span className="font-display text-base font-medium text-navy">AEGIS GRC</span>
            <span className="text-xs text-ink-muted">© 2026 AEGIS GRC</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary">
            <a href="mailto:hello@agrc.ai" className="inline-flex items-center gap-1.5 hover:text-navy">
              <Mail size={14} /> hello@agrc.ai
            </a>
            <span className="inline-flex items-center gap-1.5">
              <Phone size={14} /> +1 (555) 0100
            </span>
            <Link to="/login" className="font-semibold text-navy hover:text-accent">
              Workspace Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
