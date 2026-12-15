"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Command,
  Inbox,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { ProfilePhotoControl } from "@/components/profile-photo-control";
import { useTheme } from "@/components/theme-provider";

import { navForPath, type NavItem } from "@/lib/portal-nav";
type NotificationTab = "All" | "Unread";
type PortalNotification = { id: string; title: string; body: string | null; read: boolean; createdAt: string };

export function PortalShell({
  title,
  nav: navProp,
  children,
}: {
  title: string;
  nav: NavItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  // Role menus are defined once in portal-nav so every page shows the same sidebar.
  const nav = navForPath(pathname) ?? navProp;
  const sidebarScrollKey = `dla-portal-sidebar-scroll:${pathname.split("/")[1] || "root"}`;
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationTab, setNotificationTab] = useState<NotificationTab>("All");
  const [notificationRows, setNotificationRows] = useState<PortalNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [notificationError, setNotificationError] = useState("");

  useEffect(() => {
    document.body.classList.toggle("portal-mobile-navigation-open", mobileOpen);
    return () => document.body.classList.remove("portal-mobile-navigation-open");
  }, [mobileOpen]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioContextRef = useRef<AudioContext | null>(null);
  const soundEnabledRef = useRef(true);
  const previousNotificationCountsRef = useRef<{ total: number; messages: number } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [profileFirstName, setProfileFirstName] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const profileLabel = profileFirstName || "Profile";

  const matchingNav = useMemo(() => {
    const normalizedQuery = searchValue.trim().toLowerCase();
    if (!normalizedQuery) return nav;
    return nav.filter((item) => item.label.toLowerCase().includes(normalizedQuery));
  }, [nav, searchValue]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/auth/session-status", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as { firstName?: unknown; hasProfilePhoto?: unknown };
        if (active && typeof data.firstName === "string" && data.firstName.trim()) {
          setProfileFirstName(data.firstName.trim().split(/\s+/)[0]);
        }
        if (active && data.hasProfilePhoto === true) setProfilePhotoUrl(`/api/portal/profile-photo?updated=${Date.now()}`);
      } catch { /* Keep the neutral profile label if the session lookup is unavailable. */ }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    function handleProfilePhotoUpdated(event: Event) {
      const detail = (event as CustomEvent<{ updated?: number }>).detail;
      setProfilePhotoUrl(`/api/portal/profile-photo?updated=${detail?.updated ?? Date.now()}`);
    }
    window.addEventListener("dla:profile-photo-updated", handleProfilePhotoUpdated);
    return () => window.removeEventListener("dla:profile-photo-updated", handleProfilePhotoUpdated);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setMobileOpen(false);
        setMenuOpen(false);
        setThemeMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useLayoutEffect(() => {
    try {
      const savedScrollTop = Number(window.sessionStorage.getItem(sidebarScrollKey) ?? 0);
      const sidebarNav = document.querySelector<HTMLElement>(".portal-sidebar-nav");
      if (sidebarNav && Number.isFinite(savedScrollTop)) sidebarNav.scrollTop = savedScrollTop;
    } catch {
      // Keep navigation usable when the browser blocks session storage.
    }
  }, [pathname, sidebarScrollKey]);

  const playNotificationSound = useCallback((isMessage: boolean) => {
    const context = audioContextRef.current;
    if (!soundEnabledRef.current || !context || context.state !== "running") return;
    const startAt = context.currentTime;
    const frequencies = isMessage ? [740, 988] : [660];
    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, startAt + index * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.12, startAt + index * 0.13 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + index * 0.13 + 0.17);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt + index * 0.13);
      oscillator.stop(startAt + index * 0.13 + 0.18);
    });
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("dla-notification-sounds");
      const enabled = saved !== "off";
      soundEnabledRef.current = enabled;
      setSoundEnabled(enabled);
    } catch { /* Sounds remain enabled for this session when storage is unavailable. */ }
    function unlockAudio() {
      if (!window.AudioContext || !soundEnabledRef.current) return;
      audioContextRef.current ??= new window.AudioContext();
      if (audioContextRef.current.state === "suspended") void audioContextRef.current.resume();
    }
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);

  useEffect(() => {
    let active = true;
    async function refreshNotifications() {
      try {
        const response = await fetch("/api/portal/notifications", { cache: "no-store" });
        const result = await response.json().catch(() => ({})) as { notifications?: PortalNotification[]; unreadCount?: number; unreadMessagesCount?: number };
        if (!response.ok) throw new Error("Could not load notifications.");
        if (active) {
          const nextTotal = result.unreadCount ?? 0;
          const nextMessages = result.unreadMessagesCount ?? 0;
          const previous = previousNotificationCountsRef.current;
          if (previous) {
            if (nextMessages > previous.messages) playNotificationSound(true);
            if (nextTotal - nextMessages > previous.total - previous.messages) playNotificationSound(false);
          }
          previousNotificationCountsRef.current = { total: nextTotal, messages: nextMessages };
          setNotificationRows(result.notifications ?? []);
          setUnreadCount(nextTotal);
          setUnreadMessagesCount(nextMessages);
          setNotificationError("");
        }
      } catch (cause) {
        if (active) setNotificationError(cause instanceof Error ? cause.message : "Could not load notifications.");
      }
    }
    void refreshNotifications();
    const timer = window.setInterval(() => { void refreshNotifications(); }, 15_000);
    const handleNotificationRefresh = () => { void refreshNotifications(); };
    window.addEventListener("dla:notifications-refresh", handleNotificationRefresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("dla:notifications-refresh", handleNotificationRefresh);
    };
  }, [playNotificationSound]);

  function toggleNotificationSound() {
    const enabled = !soundEnabled;
    soundEnabledRef.current = enabled;
    setSoundEnabled(enabled);
    try { window.localStorage.setItem("dla-notification-sounds", enabled ? "on" : "off"); } catch { /* Current session preference still applies. */ }
    if (enabled && window.AudioContext) {
      audioContextRef.current ??= new window.AudioContext();
      if (audioContextRef.current.state === "suspended") void audioContextRef.current.resume();
    }
  }

  async function markNotificationRead(notificationId?: string) {
    const response = await fetch("/api/portal/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(notificationId ? { notificationId } : { markAllRead: true }),
    });
    if (!response.ok) {
      setNotificationError("Could not update notification status. Please try again.");
      return;
    }
    setNotificationRows((rows) => rows.map((row) => !notificationId || row.id === notificationId ? { ...row, read: true } : row));
    if (notificationId) {
      const target = notificationRows.find((row) => row.id === notificationId && !row.read);
      if (target) {
        setUnreadCount((count) => Math.max(0, count - 1));
        if (target.title.startsWith("New message from ")) setUnreadMessagesCount((count) => Math.max(0, count - 1));
      }
    } else {
      setUnreadCount(0);
      setUnreadMessagesCount(0);
    }
  }

  const visibleNotifications = notificationTab === "Unread" ? notificationRows.filter((row) => !row.read) : notificationRows;

  const groups = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of nav) {
      const group = item.group ?? (/dashboard/i.test(item.label) ? "Dashboards" : "Apps");
      map.set(group, [...(map.get(group) ?? []), item]);
    }
    return [...map.entries()];
  }, [nav]);
  const activeLabel = nav.find((item) => pathname === item.href)?.label ?? title;
  function notificationHref(notification: PortalNotification) {
    if (notification.title.startsWith("New student application")) return "/admin/users?role=applicant";
    if (notification.title.startsWith("New message")) return nav.find((item) => /inbox/i.test(item.label))?.href;
    if (/class scheduled|live class started/i.test(notification.title)) return nav.find((item) => /calendar|timetable/i.test(item.label))?.href;
    if (notification.title.startsWith("School announcement")) return nav.find((item) => /news|announcement/i.test(item.label))?.href;
    return undefined;
  }

  function renderNavItems(items: NavItem[]) {
    return items.map((item) => {
      const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`));
      return (
        <Link
          key={item.href}
          href={item.href}
          scroll={false}
          className={`portal-nav-link${active ? " is-active" : ""}`}
          aria-current={active ? "page" : undefined}
          onClick={(event) => {
            try {
              const sidebarNav = event.currentTarget.closest(".portal-sidebar")?.querySelector<HTMLElement>(".portal-sidebar-nav");
              if (sidebarNav) window.sessionStorage.setItem(sidebarScrollKey, String(sidebarNav.scrollTop));
            } catch {
              // Link navigation should work even if browser storage is unavailable.
            }
            setMobileOpen(false);
          }}
        >
          <span className="portal-nav-icon" aria-hidden="true">{item.icon || "•"}</span>
          <span className="portal-nav-label">{item.label}</span>
        </Link>
      );
    });
  }

  return (
    <div className={`portal-shell${collapsed ? " is-collapsed" : ""}`}>
      {mobileOpen && (
        <button
          className="portal-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`portal-sidebar${mobileOpen ? " is-open" : ""}`} aria-label="Main sidebar">
        <Link className="portal-brand" href={nav[0]?.href ?? "/"}>
          <span className="portal-brand-mark"><Image src="/dla-logo.png" alt="" width={33} height={33} /></span>
          <span className="portal-brand-copy">
            <strong>DLA Learning Hub</strong>
            <small>{title}</small>
          </span>
        </Link>
        <nav className="portal-sidebar-nav" aria-label={`${title} navigation`}>
          {groups.map(([group, items]) => (
            <section className="portal-nav-group" key={group}>
              <h2>{group}</h2>
              {renderNavItems(items)}
            </section>
          ))}
        </nav>
        <div className="portal-user-card">
          {profilePhotoUrl ? <Image src={profilePhotoUrl} alt="Profile photo" width={34} height={34} unoptimized className="portal-avatar portal-avatar-photo" onError={() => setProfilePhotoUrl(null)} /> : <div className="portal-avatar" aria-hidden="true">{profileFirstName.slice(0, 1).toUpperCase() || title.slice(0, 1).toUpperCase()}</div>}
          <div className="portal-user-copy">
            <strong>{title}</strong>
            <span>DLA account</span>
          </div>
          <LogoutButton />
        </div>
      </aside>

      <div className="portal-content">
        <header className="portal-topbar">
          <div className="portal-topbar-leading">
            <button
              className="portal-icon-button portal-mobile-menu"
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={19} />
            </button>
            <button
              className="portal-icon-button portal-collapse-button"
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-pressed={collapsed}
              onClick={() => setCollapsed((value) => !value)}
            >
              {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </button>
            <span className="portal-breadcrumb">Pages <span>/</span> {activeLabel}</span>
          </div>

          <div className="portal-topbar-actions">
            <button
              className="portal-search-trigger"
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search"
            >
              <Search size={17} />
              <span>Search</span>
              <kbd><Command size={11} /> K</kbd>
            </button>
            <Link className="portal-icon-button portal-inbox-button" scroll={false} href={nav.find((item) => /inbox|message/i.test(item.label))?.href ?? nav[0]?.href ?? "/"} aria-label={unreadMessagesCount ? `Inbox, ${unreadMessagesCount} unread messages` : "Inbox"}>
              <Inbox size={18} />
              {unreadMessagesCount > 0 && <span className="portal-count-badge">{unreadMessagesCount > 99 ? "99+" : unreadMessagesCount}</span>}
            </Link>
            <div className="portal-popover-anchor">
              <button
                className="portal-icon-button"
                type="button"
                aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((value) => !value);
                  setMenuOpen(false);
                  setThemeMenuOpen(false);
                }}
              >
                <Bell size={18} />
                {unreadCount > 0 && <span className="portal-count-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
              </button>
            </div>
            <button className="portal-icon-button" type="button" onClick={toggleNotificationSound} aria-label={soundEnabled ? "Mute notification and inbox sounds" : "Enable notification and inbox sounds"} title={soundEnabled ? "Notification sounds on" : "Notification sounds off"}>
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <div className="portal-popover-anchor">
              <button
                className="portal-theme-trigger"
                type="button"
                aria-label={`Theme: ${theme}`}
                aria-expanded={themeMenuOpen}
                onClick={() => {
                  setThemeMenuOpen((value) => !value);
                  setNotificationsOpen(false);
                  setMenuOpen(false);
                }}
              >
                {resolvedTheme === "dark" ? <Moon size={17} /> : <Sun size={17} />}
                <span>{theme === "system" ? "Auto" : theme === "dark" ? "Dark" : "Light"}</span>
                <ChevronDown size={14} />
              </button>
              {themeMenuOpen && (
                <div className="portal-popover portal-theme-menu" role="menu" aria-label="Theme">
                  {(["light", "dark", "system"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="menuitemradio"
                      aria-checked={theme === option}
                      onClick={() => {
                        setTheme(option);
                        setThemeMenuOpen(false);
                      }}
                    >
                      {option === "light" ? <Sun size={16} /> : option === "dark" ? <Moon size={16} /> : <span className="portal-auto-theme">A</span>}
                      {option === "system" ? "Auto" : option[0].toUpperCase() + option.slice(1)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="portal-popover-anchor">
              <button
                className="portal-profile-trigger"
                type="button"
                aria-label="Open account menu"
                aria-expanded={menuOpen}
                onClick={() => {
                  setMenuOpen((value) => !value);
                  setNotificationsOpen(false);
                  setThemeMenuOpen(false);
                }}
              >
                {profilePhotoUrl ? <Image src={profilePhotoUrl} alt="Profile photo" width={30} height={30} unoptimized className="portal-avatar portal-avatar-photo" onError={() => setProfilePhotoUrl(null)} /> : <span className="portal-avatar">{profileLabel.slice(0, 1).toUpperCase()}</span>}
                <span className="portal-profile-label">{profileLabel}</span>
                <ChevronDown size={14} />
              </button>
              {menuOpen && (
                <div className="portal-popover portal-account-menu">
                  <strong>{profileLabel}</strong>
                  <div className="portal-account-photo-control" aria-label="Profile picture"><ProfilePhotoControl /></div>
                  <Link href={nav[0]?.href ?? "/"} onClick={() => setMenuOpen(false)}>Home</Link>
                  <Link href={nav.find((item) => /inbox|message/i.test(item.label))?.href ?? nav[0]?.href ?? "/"} onClick={() => setMenuOpen(false)}>Inbox</Link>
                  <Link href={nav.find((item) => /chat|community/i.test(item.label))?.href ?? nav[0]?.href ?? "/"} onClick={() => setMenuOpen(false)}>Chat</Link>
                  <Link href={nav.find((item) => /activity/i.test(item.label))?.href ?? nav[0]?.href ?? "/"} onClick={() => setMenuOpen(false)}>Activity</Link>
                  <Link href={nav.find((item) => /settings|profile/i.test(item.label))?.href ?? nav[0]?.href ?? "/"} onClick={() => setMenuOpen(false)}>Account settings</Link>
                  <Link href="/contact" onClick={() => setMenuOpen(false)}>Help &amp; support</Link>
                  <div className="portal-menu-logout"><LogoutButton /></div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="portal-main">{children}</main>
      </div>

      {notificationsOpen && (
        <div className="portal-drawer-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setNotificationsOpen(false);
        }}>
          <aside className="portal-notifications-drawer" aria-label="Notifications panel">
            <div className="portal-drawer-header">
              <div>
                <span className="portal-eyebrow">Updates</span>
                <h2>Notifications</h2>
              </div>
              <button className="portal-icon-button" type="button" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}><X size={18} /></button>
            </div>
            <div className="portal-notification-tabs" role="tablist" aria-label="Notification filters">
              {(["All", "Unread"] as const).map((tab) => (
                <button key={tab} type="button" role="tab" aria-selected={notificationTab === tab} onClick={() => setNotificationTab(tab)}>{tab}</button>
              ))}
              {unreadCount > 0 && <button type="button" className="ml-auto text-xs" onClick={() => void markNotificationRead()}>Mark all read</button>}
            </div>
            {notificationError && <p className="px-4 py-2 text-sm text-[var(--danger)]" role="alert">{notificationError}</p>}
            <div className="portal-notification-list" aria-live="polite">
              {visibleNotifications.length ? visibleNotifications.map((notification) => (
                <article key={notification.id} className={`portal-notification-item${notification.read ? " is-read" : ""}`}>
                  <button type="button" className="portal-notification-title" onClick={() => !notification.read && void markNotificationRead(notification.id)}>
                    <strong>{notification.title}</strong>{!notification.read && <span className="portal-notification-unread" aria-label="Unread" />}
                  </button>
                  {notification.body && <div className="portal-notification-body">{notification.body.split(/(https?:\/\/[^\s]+)/g).map((part, index) => part.startsWith("http")
                    ? <a key={index} href={part.replace(/[),.]+$/, "")} target="_blank" rel="noreferrer" onClick={() => !notification.read && void markNotificationRead(notification.id)}>{part}</a>
                    : part)}</div>}
                  <time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString()}</time>
                  {notificationHref(notification) && <Link className="portal-notification-action" href={notificationHref(notification)!} onClick={() => { setNotificationsOpen(false); if (!notification.read) void markNotificationRead(notification.id); }}>Open related page</Link>}
                </article>
              )) : (
                <div className="portal-notification-empty">
                  <span className="portal-empty-icon"><CalendarDays size={20} /></span>
                  <strong>{notificationTab === "All" ? "You’re all caught up" : "No unread notifications"}</strong>
                  <p>Scheduled classes, announcements, messages, and application updates will appear here.</p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {searchOpen && (
        <div className="portal-search-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSearchOpen(false);
        }}>
          <section className="portal-search-dialog" role="dialog" aria-modal="true" aria-label="Global search">
            <div className="portal-search-input-row">
              <Search size={19} />
              <input
                autoFocus
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Search this portal..."
                aria-label="Search this portal"
              />
              <button className="portal-icon-button" type="button" aria-label="Close search" onClick={() => setSearchOpen(false)}><X size={17} /></button>
            </div>
            <div className="portal-search-results">
              <span className="portal-eyebrow">Pages</span>
              {matchingNav.length ? matchingNav.map((item) => (
                <Link key={item.href} href={item.href} onClick={() => setSearchOpen(false)}>
                  <span aria-hidden="true">{item.icon || <LayoutDashboard size={16} />}</span>
                  {item.label}
                  <ChevronRight size={15} />
                </Link>
              )) : <p>No matching pages in this portal.</p>}
            </div>
            <div className="portal-search-hint">Use <kbd>Ctrl</kbd> + <kbd>K</kbd> or <kbd>⌘</kbd> + <kbd>K</kbd> to search</div>
          </section>
        </div>
      )}
    </div>
  );
}
