"use client";

import { Analytics } from "@vercel/analytics/next";

const PUBLIC_PAGES = new Set([
  "/",
  "/pricing",
  "/contact",
  "/privacy",
  "/terms",
]);

export default function AutivoyaAnalytics() {
  return (
    <Analytics
      mode="production"
      beforeSend={(event) => {
        try {
          const url = new URL(
            event.url,
            window.location.origin
          );

          if (url.origin !== window.location.origin) {
            return null;
          }

          if (!PUBLIC_PAGES.has(url.pathname)) {
            return null;
          }

          return {
            ...event,
            url: `${url.origin}${url.pathname}`,
          };
        } catch {
          return null;
        }
      }}
    />
  );
}