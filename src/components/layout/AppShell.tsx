import { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ShieldCheck,
  ListChecks,
  AlertTriangle,
  ClipboardCheck,
  CheckSquare,
  FolderOpen,
  Boxes,
  Building2,
  Sparkles,
  Bot,
  Shield,
  SlidersHorizontal,
  Settings as SettingsIcon,
  Search,
  LogOut,
  ChevronRight,
  Radar, Siren, UserCheck, ClipboardList, BookOpenCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useOrg';
import { fetchNotifications } from '@/services/api';
import { roleLabel } from '@/lib/format';
import { Avatar } from '@/components/ui/Avatar';
import { AegisMark } from '@/components/brand/AegisMark';
import { MorphIcon } from '@/components/motion/MorphIcon';
import { EdgeDrawer, SlideDirection } from '@/components/motion/SlideDirection';
import { useNavDirection } from '@/components/motion/useNavDirection';

type NavEntry = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
};

type NavGroup = { heading: string; items: NavEntry[] };

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/my-work', label: 'My Work', icon: ClipboardList },
    ],
  },
  {
    heading: 'Compliance',
    items: [
      { to: '/frameworks', label: 'Frameworks', icon: ShieldCheck },
      { to: '/controls', label: 'Controls', icon: ListChecks },
      { to: '/policies', label: 'Policies', icon: BookOpenCheck },
      { to: '/risks', label: 'Risk Register', icon: AlertTriangle },
      { to: '/incidents', label: 'Incidents', icon: Siren },
      { to: '/privacy-requests', label: 'Privacy Requests', icon: UserCheck },
      { to: '/reports', label: 'Audits & Reports', icon: ClipboardCheck },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { to: '/tasks', label: 'Tasks', icon: CheckSquare },
      { to: '/checks', label: 'Automated Checks', icon: Radar },
      { to: '/evidence', label: 'Evidence Library', icon: FolderOpen },
      { to: '/assets', label: 'Assets', icon: Boxes },
      { to: '/vendors', label: 'Vendors', icon: Building2 },
    ],
  },
  {
    heading: 'Intelligence',
    items: [
      { to: '/ai', label: 'AI Assistant', icon: Sparkles },
      { to: '/agents', label: 'Agent Control Room', icon: Bot },
      { to: '/pentest', label: 'Security Validation', icon: Shield },
      { to: '/simulator', label: 'What-If Simulator', icon: SlidersHorizontal },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

function NavRow({
  item,
  collapsed = false,
  onNavigate,
}: {
  item: NavEntry;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group flex items-center gap-3 rounded-control px-3 py-2 text-sm font-medium transition-colors focus-ring ${
          isActive
            ? 'bg-navy text-white shadow-card'
            : 'text-ink-secondary hover:bg-surface-subtle/60 hover:text-navy'
        } ${collapsed ? 'justify-center px-2' : ''}`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            size={18}
            strokeWidth={1.9}
            className={isActive ? 'shrink-0 text-white' : 'shrink-0 text-ink-muted group-hover:text-navy'}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
          {!collapsed && isActive && <ChevronRight size={14} className="ml-auto text-white/60" />}
        </>
      )}
    </NavLink>
  );
}

function SidebarContent({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
}: {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}) {
  const { data: orgCtx } = useCurrentOrg();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className={`flex h-16 shrink-0 items-center justify-between border-b border-line ${collapsed ? 'px-3' : 'px-5'}`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-navy text-white">
            <AegisMark size={18} />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold leading-tight tracking-tight text-navy">AEGIS</p>
              <p className="truncate text-[11px] leading-tight text-ink-muted">
                {orgCtx?.org?.name ?? 'Compliance Platform'}
              </p>
            </div>
          )}
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-control p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-navy focus-ring lg:inline-flex"
          >
            <MorphIcon pair="sidebar-collapse" active={collapsed} size={16} />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="thin-scroll flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            {!collapsed && (
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                {group.heading}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavRow key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="shrink-0 space-y-1 border-t border-line px-3 py-4">
        <NavRow
          item={{ to: '/settings', label: 'Settings', icon: SettingsIcon }}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        <button
          type="button"
          onClick={handleSignOut}
          title={collapsed ? 'Sign out' : undefined}
          className={`flex w-full items-center gap-3 rounded-control px-3 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-crimson-light hover:text-crimson focus-ring ${
            collapsed ? 'justify-center px-2' : ''
          }`}
        >
          <LogOut size={18} strokeWidth={1.9} className="shrink-0 text-ink-muted" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );
}

function Topbar({ drawerOpen, onToggleMenu }: { drawerOpen: boolean; onToggleMenu: () => void }) {
  const { data: orgCtx } = useCurrentOrg();
  const userId = orgCtx?.userId ?? '';
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const notifsQ = useQuery({
    queryKey: ['notifications', userId],
    queryFn: () => fetchNotifications(userId),
    enabled: !!userId,
  });
  const hasUnread = (notifsQ.data ?? []).some((n: any) => !n.is_read);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return ALL_ITEMS.filter((i) => i.label.toLowerCase().includes(q)).slice(0, 6);
  }, [query]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (matches[0]) {
      navigate(matches[0].to);
      setQuery('');
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
      <button
        type="button"
        onClick={onToggleMenu}
        className="rounded-control p-2 text-ink-secondary hover:bg-surface-subtle lg:hidden focus-ring"
        aria-label={drawerOpen ? 'Close navigation' : 'Open navigation'}
      >
        <MorphIcon pair="menu-close" active={drawerOpen} size={20} />
      </button>

      {/* Search */}
      <form onSubmit={submitSearch} className="relative w-full max-w-md">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pages, controls, risks…"
          className="w-full rounded-control border border-line bg-canvas/70 py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
        {matches.length > 0 && (
          <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-card border border-line bg-surface shadow-pop">
            {matches.map((m) => (
              <button
                key={m.to}
                type="button"
                onClick={() => {
                  navigate(m.to);
                  setQuery('');
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink-secondary hover:bg-surface-subtle/50 hover:text-navy"
              >
                <m.icon size={15} className="text-ink-muted" />
                {m.label}
              </button>
            ))}
          </div>
        )}
      </form>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
        <NavLink
          to="/notifications"
          className="relative rounded-control p-2 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-navy focus-ring"
          aria-label="Notifications"
        >
          <MorphIcon pair="bell" active={hasUnread} size={19} />
        </NavLink>

        <div className="hidden h-8 w-px bg-line sm:block" />

        <NavLink
          to="/profile"
          className="flex items-center gap-2.5 rounded-control py-1 pl-1 pr-1 transition-colors hover:bg-surface-subtle sm:pr-3 focus-ring"
        >
          <Avatar name={orgCtx?.profile?.full_name} url={orgCtx?.profile?.avatar_url} size={32} />
          <span className="hidden min-w-0 text-left sm:block">
            <span className="block truncate text-xs font-semibold text-navy">
              {orgCtx?.profile?.full_name ?? 'Account'}
            </span>
            <span className="block truncate text-[11px] text-ink-muted">
              {roleLabel(orgCtx?.role ?? 'staff')}
            </span>
          </span>
        </NavLink>
      </div>
    </header>
  );
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const direction = useNavDirection();

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-surface transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <SidebarContent
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />
      </aside>

      {/* Edge-anchored mobile drawer */}
      <EdgeDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} edge="left">
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="absolute right-3 top-4 rounded-control p-1.5 text-ink-muted hover:bg-surface-subtle focus-ring"
          aria-label="Close navigation"
        >
          <MorphIcon pair="menu-close" active={true} size={18} />
        </button>
        <SidebarContent onNavigate={() => setDrawerOpen(false)} />
      </EdgeDrawer>

      {/* Main column */}
      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        <Topbar drawerOpen={drawerOpen} onToggleMenu={() => setDrawerOpen((o) => !o)} />
        <main className="mx-auto w-full max-w-page flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <SlideDirection directionKey={location.pathname} direction={direction}>
            <Outlet />
          </SlideDirection>
        </main>
        <footer className="border-t border-line px-4 py-4 text-center text-[11px] text-ink-muted sm:px-6">
          AEGIS GRC · Governance, Risk &amp; Compliance
        </footer>
      </div>
    </div>
  );
}
