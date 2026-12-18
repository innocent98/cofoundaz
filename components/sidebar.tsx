// components/Sidebar.tsx
'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import CofaundazLogo from '@/components/CofaundazLogo';
import { useNotifications } from '@/hooks/useNotifications';
import { useStartupProfile } from '@/hooks/useStartupProfile';
import { useWorkspace } from '@/components/workspace-context';
import { useMissionOpenCount } from '@/hooks/useMissionOpenCount';
import { canSee, roleLabel } from '@/lib/nav-access';
import { logout } from '@/lib/api/profile';
import {
  LayoutGrid,
  Sparkles,
  Target,
  Activity,
  ArrowRight,
  FileText,
  CheckSquare,
  Globe,
  PieChart,
  TrendingUp,
  Coins,
  Scale,
  GraduationCap,
  Wrench,
  Folder,
  Calendar,
  Users,
  Lock,
  Bell,
  Settings,
  ChevronDown,
  X,
  LogOut,
  Check,
  UserCircle,
  SlidersHorizontal,
  BarChart3,
} from 'lucide-react';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
  locked?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

interface SidebarProps {
  isOpen?: boolean;
  setIsOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  onClose?: () => void;
}

// Hidden from the sidebar on purpose; the pages still open by URL:
// - Funding Hub, Marketplace and Investor Readiness stay hidden even once every slice is built,
//   until Adebayo says to show them (2026-11-12). Don't add them back here without his word.
// Legal & Compliance is shown again since its slice 1 shipped (Adebayo, 2026-11-13). Analytics & Reports is shown
// since wave 1 passed the lead's re-walk (Adebayo, 2026-11-18); `canSee` gives it to F, TM, AC, M and BC only.
const navSections: NavSection[] = [
  {
    title: 'OVERVIEW',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutGrid },
      { label: 'AI Co-Founder', href: '/ai', icon: Sparkles },
      { label: "Today's Mission", href: '/mission', icon: Target },
      { label: 'Health Score', href: '/health', icon: Activity },
      { label: 'Roadmap', href: '/roadmap', icon: ArrowRight },
    ],
  },
  {
    title: 'BUILD',
    items: [
      { label: 'Business Builder', href: '/business-builder', icon: FileText },
      { label: 'Validation Hub', href: '/validation', icon: CheckSquare },
      { label: 'Assessment', href: '/assessment', icon: Globe },
    ],
  },
  {
    title: 'GROW',
    items: [
      { label: 'Marketing Hub', href: '/marketing', icon: PieChart },
      { label: 'Sales Hub', href: '/sales', icon: TrendingUp },
      { label: 'Finance Hub', href: '/finance', icon: Coins },
      { label: 'Analytics & Reports', href: '/analytics-reports', icon: BarChart3 },
    ],
  },
  {
    title: 'FUND & PROTECT',
    items: [
      { label: 'Legal & Compliance', href: '/legal', icon: Scale },
    ],
  },
  {
    title: 'RESOURCES',
    items: [
      { label: 'Learning Academy', href: '/academy', icon: GraduationCap },
      // Tools directory (D-TOOL-1): every role, not part of the hidden Marketplace.
      { label: 'Tools', href: '/tools', icon: Wrench },
      { label: 'Documents', href: '/documents', icon: Folder },
    ],
  },
  {
    title: 'WORKSPACE',
    items: [
      { label: 'Calendar', href: '/calendar', icon: Calendar },
      { label: 'Team', href: '/team', icon: Users },
      { label: 'Journal', href: '/journal', icon: EditIcon, locked: true },
    ],
  },
];

function initialsOf(fullName: string | null): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function EditIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

export default function Sidebar({
  isOpen = false,
  setIsOpen,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const { unreadCount } = useNotifications();
  const { name, stageLabel, logoUrl, founderName, loading } = useStartupProfile();
  const { me, role, workspaceId, workspaceName: membershipName, loading: roleLoading } = useWorkspace();
  const missionOpen = useMissionOpenCount(canSee('/mission', role), pathname ?? '');

  // Real workspace identity with neutral (non-fabricated) fallbacks.
  const workspaceName = membershipName || name?.trim() || (loading ? 'Loading…' : 'Your workspace');
  const workspaceInitial = (workspaceName.charAt(0) || 'W').toUpperCase();
  const founderDisplay = founderName?.trim() || (loading ? 'Loading…' : 'Your account');
  const founderInitials = initialsOf(founderName) || 'U';
  // The role in the workspace being viewed, not the profile's free-text title (that said "Founder" for a mentor).
  const founderRoleText = role ? roleLabel(role) : '';
  const founderAvatar = me?.profile.avatar_url ?? null;
  const founderEmail = me?.user.email ?? null;
  const memberships = me?.memberships ?? [];
  const activeWorkspaceId = workspaceId ?? me?.active_workspace_id ?? null;

  // Role-based rendering (PRD 2.1): what the role cannot open is hidden, not disabled.
  const visibleSections = navSections
    .map((section) => ({ ...section, items: section.items.filter((item) => canSee(item.href, role)) }))
    .filter((section) => section.items.length > 0);

  // Dropdown menus for the workspace switcher (top) and profile (bottom).
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (switcherRef.current && !switcherRef.current.contains(target)) setSwitcherOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // Keep the current page's item in view when the menu scrolls (short windows, phones, deep links).
  const navScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = navScrollRef.current?.querySelector('[aria-current="page"]');
    if (active && typeof active.scrollIntoView === 'function') active.scrollIntoView({ block: 'nearest' });
  }, [pathname, roleLoading, role]);

  const handleClose = () => {
    if (onClose) onClose();
    if (setIsOpen) setIsOpen(false);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await logout();
    window.location.assign('/login');
  };

  const switchWorkspace = (startupId: string) => {
    if (!startupId || startupId === activeWorkspaceId) {
      setSwitcherOpen(false);
      return;
    }
    try {
      localStorage.setItem('cf_workspace_id', startupId);
    } catch {
      /* ignore */
    }
    window.location.assign('/dashboard');
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          onClick={handleClose}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden backdrop-blur-xs transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        aria-label="Main navigation"
        className={`fixed left-0 top-0 z-50 flex h-[100dvh] max-h-[100dvh] w-64 shrink-0 flex-col overflow-hidden overscroll-none bg-brand-x061a12 p-4 text-sm font-medium text-brand-xa3b899 will-change-transform transition-all duration-300 ease-in-out ${isOpen
            ? 'visible translate-x-0 opacity-100 shadow-raised'
            : 'invisible -translate-x-full opacity-0'
          } lg:visible lg:translate-x-0 lg:opacity-100`}
      >
        <div className="flex min-h-0 w-full flex-1 flex-col">
          {/* Brand Header & Mobile Close Button */}
          <div className="flex w-full items-center justify-between gap-2 mb-6 px-2 pt-1">
            <CofaundazLogo />

            <button
              type="button"
              onClick={handleClose}
              className="lg:hidden shrink-0 p-1.5 rounded-input text-neutral-x7b9382 hover:text-white hover:bg-brand-x0e281c transition-colors cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Workspace switcher */}
          <div ref={switcherRef} className="relative mb-6">
            <button
              type="button"
              onClick={() => { setSwitcherOpen((v) => !v); setProfileOpen(false); }}
              aria-haspopup="menu"
              aria-expanded={switcherOpen}
              className="w-full bg-brand-x0c2419 border border-brand-x183b2b rounded-card p-3 flex items-center justify-between gap-2 cursor-pointer hover:border-brand-x26533d transition-colors text-left"
            >
              <div className="flex min-w-0 items-center gap-3">
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoUrl}
                    alt={`${workspaceName} logo`}
                    className="h-8 w-8 shrink-0 rounded-input object-cover"
                  />
                ) : (
                  <div className="bg-brand-x122e21 text-accent-500 font-bold h-8 w-8 shrink-0 flex items-center justify-center rounded-input text-sm">
                    {workspaceInitial}
                  </div>
                )}

                <div className="min-w-0">
                  <p className="truncate font-semibold text-white text-sm">
                    {workspaceName}
                  </p>
                  {stageLabel && (
                    <p className="truncate text-xs text-neutral-x7b9382">
                      {stageLabel}
                    </p>
                  )}
                </div>
              </div>

              <ChevronDown className={`w-4 h-4 shrink-0 text-neutral-x7b9382 transition-transform ${switcherOpen ? 'rotate-180' : ''}`} />
            </button>

            {switcherOpen && (
              <div role="menu" className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-brand-x0c2419 border border-brand-x1f4332 rounded-card shadow-raised p-1.5">
                <p className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-line-focus">Workspaces</p>
                {(memberships.length > 0
                  ? memberships
                  : [{ startup_id: activeWorkspaceId ?? 'current', name: workspaceName, role: null }]
                ).map((m) => {
                  const isActive = m.startup_id === activeWorkspaceId || memberships.length === 0;
                  return (
                    <button
                      key={m.startup_id}
                      type="button"
                      role="menuitem"
                      onClick={() => switchWorkspace(m.startup_id)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-input text-left hover:bg-brand-x122e21 transition-colors"
                    >
                      <span className="truncate text-sm text-white">{m.name?.trim() || 'Workspace'}</span>
                      {isActive && <Check className="w-4 h-4 shrink-0 text-accent-500" />}
                    </button>
                  );
                })}
                <div className="my-1.5 border-t border-brand-x183b2b" />
                <Link
                  href="/account"
                  onClick={() => { setSwitcherOpen(false); handleClose(); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-input text-sm text-brand-xa3b899 hover:text-white hover:bg-brand-x122e21 transition-colors"
                >
                  <UserCircle className="w-4 h-4 shrink-0 text-neutral-x7b9382" />
                  Account &amp; profile
                </Link>
                <Link
                  href="/settings"
                  onClick={() => { setSwitcherOpen(false); handleClose(); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-input text-sm text-brand-xa3b899 hover:text-white hover:bg-brand-x122e21 transition-colors"
                >
                  <Settings className="w-4 h-4 shrink-0 text-neutral-x7b9382" />
                  Settings &amp; billing
                </Link>
              </div>
            )}
          </div>

          {/* Unified menu container: on a phone or a short window the whole menu (groups + footer) scrolls as one area; on a wide AND tall window (`pinned` variant, globals.css) the groups scroll and the footer stays pinned */}
          <div
            ref={navScrollRef}
            data-testid="sidebar-nav-scroll"
            className="-mr-2 flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-contain pr-2 [scrollbar-color:var(--color-brand-x26533d)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-brand-x26533d [&::-webkit-scrollbar-track]:bg-transparent pinned:mr-0 pinned:overflow-hidden pinned:pr-0"
          >
            {/* Upper menu section (Navigation Groups) */}
            <div className="w-full pinned:min-h-0 pinned:flex-1 pinned:overflow-y-auto pinned:overscroll-contain pinned:pr-2 pinned:-mr-2 pinned:[scrollbar-color:var(--color-brand-x26533d)_transparent] pinned:[scrollbar-width:thin] pinned:[&::-webkit-scrollbar]:w-1.5 pinned:[&::-webkit-scrollbar-thumb]:rounded-full pinned:[&::-webkit-scrollbar-thumb]:bg-brand-x26533d pinned:[&::-webkit-scrollbar-track]:bg-transparent">
              {roleLoading ? (
                <div role="status" aria-label="Loading navigation" className="flex w-full flex-col space-y-3 px-2">
                  {Array.from({ length: 8 }, (_, i) => (
                    <div key={i} className="h-8 rounded-modal bg-brand-x0c2419 animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="flex w-full flex-col space-y-6">
                  {visibleSections.map((section) => (
                    <div key={section.title} className="w-full">
                      <p className="block w-full text-[11px] font-bold uppercase tracking-wider text-neutral-x7b9382 mb-2 px-2">
                        {section.title}
                      </p>

                      <ul className="flex w-full flex-col space-y-1">
                        {section.items.map((item) => {
                          const isActive = pathname === item.href || (item.href !== '/' && item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
                          const Icon = item.icon;

                          return (
                            <li key={item.href} className="w-full">
                              <Link
                                href={item.href}
                                onClick={handleClose}
                                aria-current={isActive ? 'page' : undefined}
                                className={`relative flex w-full items-center justify-between gap-2 px-3 py-2.5 rounded-modal transition-all ${isActive
                                    ? 'bg-brand-x0e2c1e text-white font-bold border-l-2 border-accent-500 shadow-card'
                                    : 'text-brand-xa3b899 hover:text-white hover:bg-brand-x0a2217'
                                  }`}
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <Icon
                                    className={`w-4 h-4 shrink-0 ${isActive
                                        ? 'text-accent-500'
                                        : 'text-neutral-x7b9382'
                                      }`}
                                  />

                                  <span className="truncate">
                                    {item.label}
                                  </span>
                                </div>

                                {item.locked && (
                                  <Lock className="w-3.5 h-3.5 shrink-0 text-accent-500" />
                                )}
                                {item.href === '/mission' && missionOpen > 0 && (
                                  <span
                                    aria-label={`${missionOpen} open ${missionOpen === 1 ? 'task' : 'tasks'}`}
                                    className="shrink-0 bg-accent-500 text-brand-x061a12 text-xs font-bold px-1.5 py-0.5 rounded-full"
                                  >
                                    {missionOpen > 9 ? '9+' : missionOpen}
                                  </span>
                                )}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Lower menu section (Footer Navigation & Profile) */}
            <div className="flex w-full shrink-0 flex-col pt-6 border-t border-brand-x122e21 mt-6 space-y-1 pinned:mt-auto">
              <Link
                href="/notifications"
                onClick={handleClose}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 rounded-card hover:text-white hover:bg-brand-x0a2217 transition-colors"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Bell className="w-4 h-4 shrink-0 text-neutral-x7b9382" />

                  <span className="truncate">
                    Notifications
                  </span>
                </div>

                {unreadCount > 0 && (
                  <span className="shrink-0 bg-accent-500 text-brand-x061a12 text-xs font-bold px-1.5 py-0.5 rounded-full">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>

              <Link
                href="/settings"
                onClick={handleClose}
                className="flex w-full items-center gap-3 px-3 py-2 rounded-card hover:text-white hover:bg-brand-x0a2217 transition-colors"
              >
                <Settings className="w-4 h-4 shrink-0 text-neutral-x7b9382" />

                <span className="truncate">
                  Settings & Billing
                </span>
              </Link>

              <Link
                href="/setup/mfa"
                onClick={handleClose}
                className="flex w-full items-center gap-3 px-3 py-2 rounded-card hover:text-white hover:bg-brand-x0a2217 transition-colors"
              >
                <Lock className="w-4 h-4 shrink-0 text-neutral-x7b9382" />

                <span className="truncate">
                  Security (2FA)
                </span>
              </Link>

              {/* User Profile */}
              <div ref={profileRef} className="relative pt-4 mt-2">
                <button
                  type="button"
                  onClick={() => { setProfileOpen((v) => !v); setSwitcherOpen(false); }}
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  className="flex w-full items-center justify-between gap-2 px-2 py-1 rounded-card cursor-pointer hover:bg-brand-x0a2217 transition-colors text-left"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {founderAvatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={founderAvatar} alt="Your profile photo" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                    ) : (
                      <div className="bg-brand-x122e21 text-white font-bold h-9 w-9 shrink-0 flex items-center justify-center rounded-full text-xs">
                        {founderInitials}
                      </div>
                    )}

                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white text-sm">
                        {founderDisplay}
                      </p>

                      <p className="truncate text-xs text-neutral-x7b9382">
                        {founderRoleText}
                      </p>
                    </div>
                  </div>

                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-neutral-x7b9382 transition-transform ${profileOpen ? 'rotate-180' : ''}`} />
                </button>

                {profileOpen && (
                  <div role="menu" className="absolute left-0 right-0 bottom-full mb-1.5 z-50 bg-brand-x0c2419 border border-brand-x1f4332 rounded-card shadow-raised p-1.5">
                    <div className="px-2.5 py-2">
                      <p className="truncate text-sm font-semibold text-white">{founderDisplay}</p>
                      {founderEmail && <p className="truncate text-xs text-neutral-x7b9382">{founderEmail}</p>}
                    </div>
                    <div className="my-1 border-t border-brand-x183b2b" />
                    <Link
                      href="/account"
                      onClick={() => { setProfileOpen(false); handleClose(); }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-input text-sm text-brand-xa3b899 hover:text-white hover:bg-brand-x122e21 transition-colors"
                    >
                      <UserCircle className="w-4 h-4 shrink-0 text-neutral-x7b9382" />
                      Profile
                    </Link>
                    <Link
                      href="/notifications?tab=preferences"
                      onClick={() => { setProfileOpen(false); handleClose(); }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-input text-sm text-brand-xa3b899 hover:text-white hover:bg-brand-x122e21 transition-colors"
                    >
                      <SlidersHorizontal className="w-4 h-4 shrink-0 text-neutral-x7b9382" />
                      Preferences
                    </Link>
                    <Link
                      href="/settings"
                      onClick={() => { setProfileOpen(false); handleClose(); }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-input text-sm text-brand-xa3b899 hover:text-white hover:bg-brand-x122e21 transition-colors"
                    >
                      <Settings className="w-4 h-4 shrink-0 text-neutral-x7b9382" />
                      Settings &amp; billing
                    </Link>
                    <div className="my-1 border-t border-brand-x183b2b" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      disabled={loggingOut}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-input text-sm text-danger-xe88b7d hover:text-white hover:bg-danger-x3a1a16 disabled:opacity-60 transition-colors"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      {loggingOut ? 'Signing out…' : 'Sign out'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}