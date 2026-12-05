import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  FileText,
  Gauge,
  LayoutDashboard,
  Menu,
  Moon,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { api } from "../services/api";
import { CommandPalette } from "./CommandPalette";

interface LayoutProps {
  children: React.ReactNode;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

const NAV_GROUPS = [
  {
    section: "Monitor",
    items: [
      { to: "/", label: "Overview", icon: LayoutDashboard },
      { to: "/stream", label: "Live Stream", icon: Radio },
    ],
  },
  {
    section: "Investigate",
    items: [
      { to: "/auditor", label: "Conversation Auditor", icon: FileSearch },
      { to: "/calls", label: "Call Explorer", icon: Activity },
      { to: "/incidents", label: "Incidents", icon: AlertTriangle },
    ],
  },
  {
    section: "Govern",
    items: [
      { to: "/policies", label: "Policies", icon: SlidersHorizontal },
      { to: "/invariants", label: "Invariants", icon: ShieldCheck },
    ],
  },
  {
    section: "Operate",
    items: [
      { to: "/benchmarks", label: "Performance", icon: Gauge },
      { to: "/reports", label: "Reports", icon: FileText },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const ROUTE_META: Record<string, { crumb: string; title: string }> = {
  "/": { crumb: "Monitor / Overview", title: "Overview" },
  "/stream": { crumb: "Monitor / Live Stream", title: "Live Stream" },
  "/auditor": { crumb: "Investigate / Conversation Auditor", title: "Conversation Auditor" },
  "/calls": { crumb: "Investigate / Call Explorer", title: "Call Explorer" },
  "/incidents": { crumb: "Investigate / Incidents", title: "Incidents" },
  "/policies": { crumb: "Govern / Policies", title: "Policies" },
  "/invariants": { crumb: "Govern / Invariants", title: "Invariant Center" },
  "/benchmarks": { crumb: "Operate / Performance", title: "Performance" },
  "/reports": { crumb: "Operate / Reports", title: "Reports" },
  "/settings": { crumb: "Operate / Settings", title: "Settings" },
};

const WordmarkLogo: React.FC<{ collapsed: boolean }> = ({ collapsed }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M12 2L4 5.5V11.5C4 16.8 7.4 21.6 12 23C16.6 21.6 20 16.8 20 11.5V5.5L12 2Z"
        fill="#0F766E"
      />
      <path
        d="M7.5 12H9.5L10.8 8.5L13.2 15.5L14.5 12H16.5"
        stroke="#FFFFFF"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
    {!collapsed && (
      <div className="min-w-0">
        <div className="text-[14px] font-semibold tracking-tight text-white truncate">VaaniGuard</div>
        <div className="text-[11px] leading-[14px] text-slate-400 truncate">Voice Compliance</div>
      </div>
    )}
  </div>
);

export const Layout: React.FC<LayoutProps> = ({ children, theme, onToggleTheme }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [health, setHealth] = useState<{ status: string; gemini_available: boolean } | null>(null);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const meta = location.pathname.startsWith("/calls/")
      ? {
          crumb: `Investigate / Call Explorer / ${location.pathname.replace("/calls/", "")}`,
          title: `${decodeURIComponent(location.pathname.replace("/calls/", ""))} · Call Detail`,
        }
      : ROUTE_META[location.pathname] || { crumb: "Workspace", title: "Workspace" };
    document.title = `${meta.title} · VaaniGuard AI`;
  }, [location.pathname]);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => setHealth({ status: "degraded", gemini_available: false }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const currentCrumb = location.pathname.startsWith("/calls/")
    ? `Investigate / Call Explorer / ${decodeURIComponent(location.pathname.replace("/calls/", ""))}`
    : ROUTE_META[location.pathname]?.crumb || "Workspace";

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--vg-sidebar)] text-slate-100 border-r border-slate-800/80">
      <div className="flex items-center justify-between h-12 px-3 border-b border-slate-800/80">
        <WordmarkLogo collapsed={collapsed} />
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1 rounded-control text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Toggle sidebar"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 rounded-control text-slate-400 hover:text-white"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.section}>
            {!collapsed && (
              <div className="px-2.5 mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.section}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 px-2.5 py-1.5 rounded-control text-[13px] font-medium transition-colors ${
                        isActive
                          ? "bg-[#0F766E] text-white"
                          : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                      }`
                    }
                    title={collapsed ? item.label : undefined}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="p-3 border-t border-slate-800/80 text-[11px] leading-[16px] text-slate-400 space-y-0.5">
          <div className="font-mono text-slate-300">v1.0.0</div>
          <div>Synthetic data · Not official Yubi policy</div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--vg-bg)] text-[var(--vg-text)]">
      {/* Desktop Sidebar (240px expanded, 64px collapsed) */}
      <aside className={`hidden lg:block shrink-0 transition-all duration-150 ${collapsed ? "w-16" : "w-60"}`}>
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-60 h-full">{sidebarContent}</div>
          <div className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-12 bg-[var(--vg-surface)] border-b border-[var(--vg-border)] px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-control border border-[var(--vg-border)] text-[var(--vg-text-muted)] hover:text-[var(--vg-text)]"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-[12px] text-[var(--vg-text-muted)] truncate font-medium">{currentCrumb}</div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Open command search (Ctrl+K)"
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-control border border-[var(--vg-border)] bg-[var(--vg-bg)] text-[12px] text-[var(--vg-text-muted)] hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search calls & policies…</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.2 rounded bg-[var(--vg-surface)] border border-[var(--vg-border)] font-mono text-[10px]">
                Ctrl K
              </kbd>
            </button>

            <span className="hidden md:inline-flex items-center px-2 py-1 rounded-control text-[11px] font-medium bg-[var(--vg-surface-muted)] text-[var(--vg-text-muted)] border border-[var(--vg-border)]">
              Local demo · Synthetic data
            </span>

            <span
              title={health?.status === "healthy" ? "Audit engine and SQLite WAL connected" : "Checking backend health"}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-control text-[11px] font-medium border border-[var(--vg-border)] bg-[var(--vg-surface)] text-[var(--vg-text-muted)]"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health?.status === "healthy" ? "bg-[#15803D] dark:bg-[#4ADE80]" : "bg-[#B45309]"
                }`}
              />
              <span className="hidden sm:inline">{health?.status === "healthy" ? "Healthy" : "Degraded"}</span>
            </span>

            <button
              onClick={onToggleTheme}
              className="p-1.5 rounded-control border border-[var(--vg-border)] text-[var(--vg-text-muted)] hover:text-[var(--vg-text)] hover:bg-[var(--vg-surface-muted)]"
              aria-label="Toggle theme"
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};
