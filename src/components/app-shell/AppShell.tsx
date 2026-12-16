"use client";

/** One authorized navigation projection for the persistent sidebar, rail and mobile drawer. */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { unreadByNavigation } from "@/components/notifications/notification-presentation";
import type { NavItem } from "./nav-items";
import { NavIcon } from "./NavIcon";
import { SignOutButton } from "./SignOutButton";
import { NotificationBell, usePersonalNotifications } from "@/components/notifications/NotificationBell";

/**
 * Server-resolved tenant/user context passed DOWN from the `(app)` server layout
 * (Story 2.1, Task 4). These are PRESENTATIONAL display values only — the authority
 * stays server-side (`resolveTenantContext`). The shell never re-resolves or trusts
 * client state for authorization.
 */
export type AppShellContext = {
  /** Active tenant/company display name, or null when unavailable. */
  readonly tenantName: string | null;
  /** Current user's email (display only), or null when unavailable. */
  readonly userEmail: string | null;
};

function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  // Exact match today; `startsWith` keeps active state correct once detail routes land.
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Presentation only. No fallback links, grants or sample destinations from the export.
function navigationSection(href: string) {
  if (href.startsWith("/admin/") || href === "/settings") return "KOPPLAS";
  if (["/customers", "/calculations", "/quotes", "/files"].includes(href)) return "Register";
  return "";
}

// Claude v1 Icon.jsx glyphs for corresponding destinations. Keep the supplied
// glyph for destinations without a direct counterpart in the export.
const shellIcons: Partial<Record<string, string[]>> = {
  "/dashboard": ["M4 3h5q1 0 1 1v7q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM15 3h5q1 0 1 1v3q0 1-1 1h-5q-1 0-1-1V4q0-1 1-1ZM15 12h5q1 0 1 1v7q0 1-1 1h-5q-1 0-1-1v-7q0-1 1-1ZM4 16h5q1 0 1 1v3q0 1-1 1H4q-1 0-1-1v-3q0-1 1-1Z"],
  "/jobs": ["m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"],
  "/customers": ["M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18ZM6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4"],
  "/time-reports": ["M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0"],
  "/my-day": ["M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 15l2 2 4-4"],
};

// Visible mark from the supplied Claude Design v1 shell, without export metadata.
function ShellBrand({ rail = false }: { rail?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-[9px] text-ink">
      <svg aria-hidden="true" viewBox="0 0 542 542" className="size-[30px] shrink-0 fill-current">
        <path d="M428.75,0H113.25C50.7,0,0,50.7,0,113.25v315.5c0,62.55,50.7,113.25,113.25,113.25h315.5c62.55,0,113.25-50.7,113.25-113.25V113.25c0-62.55-50.7-113.25-113.25-113.25ZM200.02,453.62c0,9.81-7.95,17.77-17.77,17.77h-51.02c-9.81,0-17.77-7.95-17.77-17.77v-151.36c0-9.81,7.95-17.77,17.77-17.77h51.02c9.81,0,17.77,7.95,17.77,17.77v151.36ZM200.02,235.32c0,9.81-7.95,17.77-17.77,17.77h-51.02c-9.81,0-17.77-7.95-17.77-17.77V85.11c0-9.81,7.95-17.77,17.77-17.77h51.02c9.81,0,17.77,7.95,17.77,17.77v150.21ZM253.56,224.7l97.44-146.16c3.3-4.95,8.85-7.92,14.8-7.91l62.84.06c14.37.01,22.78,16.19,14.53,27.96l-102.29,145.95c-3.32,4.73-8.73,7.55-14.5,7.57l-57.99.15c-14.21.04-22.71-15.8-14.83-27.62ZM428.94,465.78l-62.9.06c-5.91,0-11.44-2.93-14.75-7.83l-97.62-144.76c-7.88-11.68.32-27.44,14.41-27.7l58.37-1.06c5.91-.11,11.48,2.73,14.87,7.57l102.15,145.76c8.25,11.77-.16,27.95-14.53,27.96Z" />
      </svg>
      <span className={`truncate text-[26px] font-semibold uppercase leading-none tracking-[-0.022em] ${rail ? "sr-only" : ""}`}>
        Kopplas
      </span>
    </span>
  );
}

function NavLinks({
  rail = false,
  pathname,
  navigation,
  counts,
  onNavigate,
}: {
  rail?: boolean;
  pathname: string | null;
  navigation: readonly NavItem[];
  counts: ReadonlyMap<string, number>;
  onNavigate?: () => void;
}) {
  return (
    <>
      {["", "Register", "KOPPLAS"].map(section => {
        const items = navigation.filter(item => navigationSection(item.href) === section);
        if (!items.length) return null;
        return (
          <div key={section}>
            {section && (rail
              ? <div aria-hidden="true" className="mx-1.5 my-2 border-t border-border-default" />
              : <p className="px-ds-5 pb-ds-3 pt-ds-6 text-micro font-medium uppercase text-text-tertiary">{section}</p>)}
            <ul className="flex flex-col gap-px">
              {items.map(item => {
                const active = isActive(pathname, item.href);
                const unread = counts.get(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      aria-label={item.label}
                      aria-description={unread ? `${unread} olästa notiser` : undefined}
                      className={[
                        "group/navlink relative flex min-h-11 items-center gap-ds-5 rounded-lg text-label motion-safe:transition-colors md:pointer-fine:min-h-[34px]",
                        "focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                        rail ? "justify-center" : active ? "px-ds-5 md:pl-[18px]" : "px-ds-5",
                        active ? "bg-page font-medium text-text-primary" : "text-text-secondary hover:bg-hover",
                      ].join(" ")}
                    >
                      {active && !rail && <span aria-hidden="true" className="absolute left-1 h-[18px] w-[3px] bg-signal md:left-[7px] forced-colors:border-l-[3px]" />}
                      <NavIcon paths={shellIcons[item.href] ?? item.iconPaths} className={`size-4 shrink-0 ${active && rail ? "[stroke-width:2.25] forced-colors:outline" : ""}`} />
                      {rail ? (
                        <span aria-hidden="true" className="pointer-events-none fixed left-[68px] z-50 whitespace-nowrap rounded-control bg-ink px-3 py-1 text-caption text-white opacity-0 shadow-popover group-hover/navlink:opacity-100 group-focus/navlink:opacity-100">
                          {item.label}
                        </span>
                      ) : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                      {unread && (
                        <span aria-hidden="true" className={`rounded-full bg-signal px-1 text-center font-medium tabular-nums text-ink ${rail ? "absolute right-0 top-0 min-w-4 text-[10px] leading-4" : "min-w-5 text-xs leading-5"}`}>
                          {unread > 9 ? "9+" : unread}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
}

export function AppShell({
  children,
  context,
  navigation,
}: {
  children: React.ReactNode;
  /**
   * Server-resolved tenant/user context (Task 4). REQUIRED — the shell is mounted ONLY
   * after a successful `resolveTenantContext` in the `(app)` server layout. Making this
   * required fails LOUD at the type level: a caller cannot mount authenticated-looking
   * chrome with no tenant label and no sign-out (a silent half-broken shell) by omitting
   * it (review fix: AppShell context was optional and failed open).
   */
  context: AppShellContext;
  /** Server-derived, role-filtered presentation DTO. */
  navigation: readonly NavItem[];
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [popover, setPopover] = useState<"profile" | "notifications" | null>(null);
  const profileRef = useRef<HTMLButtonElement>(null);
  const openUtilityRef = useRef<HTMLDivElement>(null);
  const notifications = usePersonalNotifications();
  const counts = unreadByNavigation(notifications.items, navigation);
  const [rail, setRail] = useState(false);
  const toggleLabel = rail ? "Visa hela menyn" : "Minimera menyn";

  useEffect(() => {
    const tablet = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
    const update = () => {
      let preference: string | null = null;
      try { preference = localStorage.getItem("kopplas-meny-liten"); } catch { /* Optional display preference. */ }
      setRail(preference === null ? tablet.matches : preference === "1");
    };
    queueMicrotask(update);
    tablet.addEventListener("change", update);
    return () => tablet.removeEventListener("change", update);
  }, []);

  const toggleSidebar = () => {
    setRail(!rail);
    try { localStorage.setItem("kopplas-meny-liten", rail ? "0" : "1"); } catch { /* Session-only fallback. */ }
  };

  useEffect(() => {
    if (!popover) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !openUtilityRef.current?.contains(event.target)) setPopover(null);
    };
    const closeProfile = (event: KeyboardEvent) => {
      if (popover === "profile" && event.key === "Escape") {
        event.preventDefault();
        setPopover(null);
        profileRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", closeProfile);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", closeProfile);
    };
  }, [popover]);

  const [skipFocused, setSkipFocused] = useState(false);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const activeItem = navigation.find((item) => isActive(pathname, item.href));
  const pageTitle = activeItem?.label ?? "Kopplas";

  // Explicit close (Escape / overlay / close button): return focus to the toggle (UX-DR35).
  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    hamburgerRef.current?.focus();
  }, []);

  // Link activation closes the drawer; navigation moves focus to the new page.
  const handleDrawerNavigate = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    if (!drawerOpen) return;
    // Move focus into the drawer on open (predictable focus, UX-DR35) and lock
    // background scroll while the modal drawer is open.
    closeButtonRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  // Close the drawer if the viewport grows to md+, where the toggling hamburger is
  // hidden (`md:hidden`). Bare state reset — not `closeDrawer` — so we don't try to
  // focus the now-hidden hamburger; the scroll-lock effect cleanup releases overflow.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
    };
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  // Escape closes; Tab is trapped within the drawer panel.
  const onDrawerKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = drawerRef.current;
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      // If focus has drifted outside the panel (e.g. a click on dead space moved it to
      // <body>), pull it back in rather than letting Tab escape the modal drawer.
      if (!panel.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [closeDrawer],
  );

  return (
    <>
      {/* Skip-to-content: first focusable element, visible on focus (UX §10). Always in
          the a11y tree; parked off-screen (`-top-24`) and pulled into view (`top-4`) by
          toggling a Tailwind class on the React focus/blur events. (Event-driven rather
          than a `focus:` CSS variant so it is robust and verifiable.) */}
      <a
        href="#main-content"
        onFocus={() => setSkipFocused(true)}
        onBlur={() => setSkipFocused(false)}
        // `focus:top-4` is a CSS fallback so the link still reveals for keyboard users
        // during the pre-hydration window (before the onFocus/onBlur handlers attach).
        className={`fixed left-4 z-[100] min-h-11 rounded-lg bg-ink px-4 py-3 text-ds-13 font-medium text-white shadow-lg focus:top-4 ${
          skipFocused ? "top-4" : "-top-24"
        }`}
      >
        Hoppa till innehåll
      </a>

      <div className="flex min-h-screen w-full flex-col bg-page text-text-primary md:flex-row">
        {/* A single banner landmark keeps the same controls mounted across breakpoints.
            It is a sidebar at md+, never an additional desktop title bar. */}
        <header className={`relative flex shrink-0 flex-wrap items-center gap-1 border-b border-border-default bg-page px-3 py-2 md:sticky md:top-0 md:z-30 md:h-dvh md:flex-col md:flex-nowrap md:items-stretch md:gap-0 md:border-b-0 md:border-r md:bg-sunken md:p-0 ${rail ? "md:w-16" : "md:w-sidebar"}`}>
          <div className={`relative hidden h-topbar shrink-0 items-center md:flex ${rail ? "justify-center" : "px-ds-6"}`}>
            <ShellBrand rail={rail} />
            <button
              type="button"
              aria-expanded={!rail}
              aria-controls="shell-navigation"
              aria-label={toggleLabel}
              title={toggleLabel}
              onClick={toggleSidebar}
              className="absolute -right-3.5 z-10 grid size-7 place-items-center rounded-full border border-border-strong bg-page text-text-primary shadow-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ink"
            >
              <NavIcon paths={[rail ? "m9 18 6-6-6-6" : "m15 18-6-6 6-6"]} className="size-[14px] [stroke-width:2.25]" />
            </button>
          </div>
          <nav id="shell-navigation" aria-label="Huvudnavigation" className="hidden min-h-0 flex-1 overflow-y-auto p-2 md:block">
            <NavLinks rail={rail} pathname={pathname} navigation={navigation} counts={counts} />
          </nav>

          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => { setPopover(null); setDrawerOpen(true); }}
            aria-label="Öppna meny"
            aria-expanded={drawerOpen}
            aria-controls="mobile-drawer"
            className="grid size-11 place-items-center rounded-lg text-text-secondary hover:bg-hover focus-visible:outline-2 focus-visible:outline-ink md:hidden"
          >
            <NavIcon paths={["M3.75 6.75h16.5M3.75 12h16.5M3.75 17.25h16.5"]} className="size-6" />
          </button>
          <p className="min-w-0 flex-1 truncate text-label font-medium md:hidden">{pageTitle}</p>

          <div data-slot="primary-action" className="contents md:flex md:shrink-0 md:flex-col md:gap-2 md:pt-1">
            <div className="order-1 md:order-none md:px-2">
              <SignOutButton shell={rail ? "rail" : "wide"} />
            </div>
            <div className={`contents md:flex md:items-center md:border-t md:border-border-default md:py-3 ${rail ? "md:flex-col" : "md:gap-1 md:px-3"}`}>
              <div ref={popover === "notifications" ? openUtilityRef : null} className="contents">
                <NotificationBell
                  model={notifications}
                  open={popover === "notifications"}
                  onOpenChange={open => setPopover(open ? "notifications" : null)}
                />
              </div>
              <div ref={popover === "profile" ? openUtilityRef : null} className={`relative order-2 w-full min-w-0 md:order-first ${rail ? "md:px-1" : "md:flex-1"}`}>
                <button
                  ref={profileRef}
                  type="button"
                  aria-label="Profil"
                  aria-describedby={[context.tenantName && "shell-tenant", context.userEmail && "shell-user"].filter(Boolean).join(" ") || undefined}
                  title={rail ? [context.tenantName, context.userEmail, "Profil"].filter(Boolean).join(" · ") : "Profil"}
                  aria-expanded={popover === "profile"}
                  onClick={() => setPopover(popover === "profile" ? null : "profile")}
                  className="flex min-h-11 w-full items-center gap-1 rounded-lg px-1 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-ink"
                >
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    {context.tenantName && <span id="shell-tenant" data-testid="tenant-context" className="break-words text-sm font-medium md:truncate">{context.tenantName}</span>}
                    {context.userEmail && <span id="shell-user" data-testid="current-user" className="break-all text-ds-12 text-text-tertiary md:truncate">{context.userEmail}</span>}
                    {!context.tenantName && !context.userEmail && <span className="text-ds-12">Profil</span>}
                  </span>
                  <NavIcon paths={["m6 9 6 6 6-6"]} className={`size-4 shrink-0 text-text-tertiary md:rotate-180 ${rail ? "md:hidden" : ""}`} />
                </button>
                {popover === "profile" && (
                  <div className="absolute left-0 top-full z-50 mt-1 max-h-[60dvh] w-56 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-border-default bg-page p-2 shadow-sheet md:bottom-full md:top-auto md:mb-1 [&_a]:flex [&_a]:min-h-11 [&_a]:items-center [&_a]:rounded-lg [&_a]:px-2 [&_a]:text-ds-13 [&_a]:hover:bg-hover [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-ink">
                    <p className="hidden break-all px-2 py-1 text-caption text-text-secondary md:block">{[context.tenantName, context.userEmail].filter(Boolean).join(" · ")}</p>
                    {navigation.some(item => item.href === "/scheduling") && <Link href="/settings/calendar" onClick={() => setPopover(null)}>Min kalender</Link>}
                    <Link href="/settings/notifications" onClick={() => setPopover(null)}>Notisinställningar</Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-y-auto p-4 focus:outline-none lg:p-6"
        >
          {children}
        </main>
      </div>

      {/* Drawer (small screens only). Conditionally rendered so it is absent from the
          DOM/a11y tree when closed; `md:hidden` keeps it from showing at md+. */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Stäng meny"
            tabIndex={-1}
            onClick={closeDrawer}
            className="absolute inset-0 bg-scrim"
          />
          <div
            id="mobile-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Huvudmeny"
            onKeyDown={onDrawerKeyDown}
            className="absolute inset-y-0 left-0 flex w-72 max-w-[calc(100%-2rem)] flex-col bg-sunken shadow-sheet"
          >
            <div className="flex min-h-topbar shrink-0 items-center justify-between gap-ds-4 px-ds-6">
              <ShellBrand />
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeDrawer}
                aria-label="Stäng meny"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-text-secondary hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="size-6"
                >
                  <path d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <nav aria-label="Huvudnavigation" className="min-h-0 flex-1 overflow-y-auto px-2 py-4">
              <NavLinks counts={counts} pathname={pathname} navigation={navigation} onNavigate={handleDrawerNavigate} />
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
