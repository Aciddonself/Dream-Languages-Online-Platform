"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { readCookiePreferences, type CookiePreferences } from "@/components/cookie-consent";

const CONSENT_CHANGE_EVENT = "dla:cookie-preferences-changed";
const PRIVATE_PREFIXES = ["/admin", "/hoc", "/teacher", "/student", "/finance", "/applicant", "/login", "/admin-login"];
let fallbackSessionId = "";

function getSessionId() {
  try {
    const saved = window.sessionStorage.getItem("dla-analytics-session");
    if (saved) return saved;
    const next = crypto.randomUUID();
    window.sessionStorage.setItem("dla-analytics-session", next);
    return next;
  } catch {
    fallbackSessionId ||= crypto.randomUUID();
    return fallbackSessionId;
  }
}

function publicPath(path: string) {
  return !PRIVATE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function cleanTag(value: string | null, max: number) {
  return value?.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, max) || undefined;
}

function getCampaignTag(key: "utm_source" | "utm_medium" | "utm_campaign", queryValue: string | null, max: number) {
  const fresh = cleanTag(queryValue, max);
  try {
    if (fresh) window.sessionStorage.setItem(`dla-analytics-${key}`, fresh);
    return fresh ?? cleanTag(window.sessionStorage.getItem(`dla-analytics-${key}`), max);
  } catch {
    return fresh;
  }
}

export function FirstPartyAnalytics() {
  const pathname = usePathname();
  const [preferences, setPreferences] = useState<CookiePreferences | null>(null);

  useEffect(() => {
    queueMicrotask(() => setPreferences(readCookiePreferences()));
    const onChange = (event: Event) => setPreferences((event as CustomEvent<CookiePreferences>).detail);
    window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!preferences?.analytics || !publicPath(pathname)) return;
    const params = new URLSearchParams(window.location.search);
    const base = {
      path: pathname,
      sessionId: getSessionId(),
      source: getCampaignTag("utm_source", params.get("utm_source"), 80),
      medium: getCampaignTag("utm_medium", params.get("utm_medium"), 80),
      campaign: getCampaignTag("utm_campaign", params.get("utm_campaign"), 120),
    };
    const send = (payload: Record<string, string | undefined>) => {
      void fetch("/api/analytics/event", {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => undefined);
    };

    send({ ...base, eventType: "page_view" });
    const onClick = (event: MouseEvent) => {
      const element = event.target instanceof Element ? event.target.closest("a,button") : null;
      if (!element || element.closest("form")) return;
      if (element instanceof HTMLAnchorElement) {
        const href = element.getAttribute("href");
        if (!href) return;
        try {
          const url = new URL(href, window.location.href);
          const targetPath = url.origin === window.location.origin ? url.pathname : `external:${url.hostname}`;
          send({ ...base, eventType: "click", targetPath });
        } catch { /* Ignore non URL links. */ }
      } else {
        send({ ...base, eventType: "click", targetPath: `button:${element.getAttribute("data-analytics-name") ? "named" : "button"}` });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pathname, preferences]);

  return null;
}
