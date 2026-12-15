'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import BrandLogo from '@/components/brand/BrandLogo';
import {
  LayoutDashboard,
  Flag,
  CreditCard,
  Users,
  Shield,
  FileText,
  AlertTriangle,
  Lock,
  Menu,
  X,
} from 'lucide-react';
import { getAdminMe, isHidden404, ApiError, AdminMeResponse } from '@/lib/api/admin';
import { SuperAdminOverviewView } from '@/components/super-admin/super-admin-overview-view';
import { SuperAdminFlagsView } from '@/components/super-admin/super-admin-flags-view';
import { SuperAdminBillingView } from '@/components/super-admin/super-admin-billing-view';
import { SuperAdminStaffView } from '@/components/super-admin/super-admin-staff-view';
import { SuperAdminAuditView } from '@/components/super-admin/super-admin-audit-view';
import { SuperAdminDangerView } from '@/components/super-admin/super-admin-danger-view';
import { SuperAdminSecurityView } from '@/components/super-admin/super-admin-security-view';

type SuperAdminTab =
  | 'Overview'
  | 'Feature flags'
  | 'Billing overrides'
  | 'Staff access'
  | 'Audit log'
  | 'Security'
  | 'Danger zone';

export default function SuperAdminPortal(): React.JSX.Element | null {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SuperAdminTab>('Overview');
  const [currentStaff, setCurrentStaff] = useState<AdminMeResponse | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [probeFailed, setProbeFailed] = useState(false);
  const [probeAttempt, setProbeAttempt] = useState(0);

  // Not staff, an Admin, or a console call that comes back as the hidden 404 mid-session: go to
  // /dashboard with no message (never show "access denied").
  const onAccessLost = useCallback(() => {
    setIsAuthorized(false);
    router.replace('/dashboard');
  }, [router]);

  // On entry call GET /admin/me. 200 + role "super_admin" shows the console; 200 + "admin" or the
  // hidden 404 goes to /dashboard. A 401 is already being sent to /login by apiClient, and any
  // other failure says nothing about who this is, so it offers a retry instead of bouncing.
  useEffect(() => {
    let isMounted = true;
    queueMicrotask(() => {
      void (async () => {
        try {
          const me = await getAdminMe();
          if (!isMounted) return;
          if (me?.role === 'super_admin') {
            setCurrentStaff(me);
            setIsAuthorized(true);
            setIsLoadingAuth(false);
          } else {
            router.replace('/dashboard');
          }
        } catch (err) {
          if (!isMounted) return;
          if (isHidden404(err)) {
            router.replace('/dashboard');
            return;
          }
          if (err instanceof ApiError && err.status === 401) return;
          setProbeFailed(true);
          setIsLoadingAuth(false);
        }
      })();
    });
    return () => {
      isMounted = false;
    };
  }, [router, probeAttempt]);

  if (probeFailed) {
    return (
      <div className="min-h-screen bg-surface-subtle flex items-center justify-center p-6 font-body">
        <div role="alert" className="max-w-sm text-center space-y-3">
          <p className="text-sm text-ink">Something went wrong. Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => {
              setProbeFailed(false);
              setIsLoadingAuth(true);
              setProbeAttempt((n) => n + 1);
            }}
            className="px-4 py-2 text-sm font-medium bg-brand-strong text-white rounded-input hover:bg-brand-hover"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Loading, redirecting or not a Super Admin: render nothing, so no console chrome flashes.
  if (isLoadingAuth || !isAuthorized) {
    return null;
  }

  const navItems: Array<{ tab: SuperAdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { tab: 'Overview', label: 'Overview', icon: LayoutDashboard },
    { tab: 'Feature flags', label: 'Feature flags', icon: Flag },
    { tab: 'Billing overrides', label: 'Billing overrides', icon: CreditCard },
    { tab: 'Staff access', label: 'Staff access', icon: Users },
    { tab: 'Audit log', label: 'Audit log', icon: FileText },
    { tab: 'Security', label: 'Security', icon: Shield },
    { tab: 'Danger zone', label: 'Danger zone', icon: AlertTriangle },
  ];

  return (
    <div className="min-h-screen bg-surface-subtle flex flex-col font-body">
      {/* Persistent Console Banner across every tab */}
      <div className="bg-neutral-900 text-surface px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 tracking-wide">
        <Lock className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" />
        <span>All actions on this console are permanently logged.</span>
      </div>

      {/* Top Header Bar */}
      <header className="bg-surface border-b border-line sticky top-0 z-30 px-4 md:px-8 py-3.5 flex items-center justify-between shadow-card">
        <div className="flex items-center gap-4">
          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setIsMobileNavOpen((prev) => !prev)}
            className="md:hidden p-1.5 text-ink-muted hover:text-ink rounded-input hover:bg-surface-subtle transition-colors"
            aria-label="Toggle navigation"
          >
            {isMobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Logo & Portal Title */}
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div className="h-4 w-px bg-line hidden md:block" />
            <span className="text-xs font-bold font-display uppercase tracking-wider text-brand-600">
              Super Admin Console
            </span>
          </div>
        </div>

        {/* User Info & Role Badge */}
        <div className="flex items-center gap-3">
          <div className="text-right hidden md:block">
            <div className="text-xs font-semibold text-ink">
              {currentStaff?.email || 'Super Admin'}
            </div>
          </div>
          <span className="px-2.5 py-1 text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200 rounded-pill uppercase tracking-wider">
            Super admin
          </span>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* Desktop Sidebar Navigation */}
        <aside className="w-full md:w-64 bg-surface border-r border-line p-4 hidden md:block flex-shrink-0">
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.tab;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => setActiveTab(item.tab)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-input transition-colors ${
                    isActive
                      ? 'bg-brand-strong text-white shadow-card'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Mobile Navigation Drawer */}
        {isMobileNavOpen && (
          <div className="md:hidden bg-surface border-b border-line p-3 space-y-1 shadow-card animate-in fade-in duration-150">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.tab;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.tab);
                    setIsMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-input transition-colors ${
                    isActive
                      ? 'bg-brand-strong text-white'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Content Area */}
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'Overview' && <SuperAdminOverviewView onAccessLost={onAccessLost} />}
          {activeTab === 'Feature flags' && <SuperAdminFlagsView onAccessLost={onAccessLost} />}
          {activeTab === 'Billing overrides' && <SuperAdminBillingView onAccessLost={onAccessLost} />}
          {activeTab === 'Staff access' && <SuperAdminStaffView currentStaff={currentStaff} onAccessLost={onAccessLost} />}
          {activeTab === 'Audit log' && <SuperAdminAuditView onAccessLost={onAccessLost} />}
          {activeTab === 'Security' && <SuperAdminSecurityView />}
          {activeTab === 'Danger zone' && <SuperAdminDangerView currentStaff={currentStaff} onAccessLost={onAccessLost} />}
        </main>
      </div>
    </div>
  );
}
