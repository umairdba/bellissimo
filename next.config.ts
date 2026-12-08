import path from "node:path";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

// Demo/staging deployments set NOINDEX=1 so search engines skip the site.
if (process.env.NOINDEX === "1") securityHeaders.push({ key: "X-Robots-Tag", value: "noindex, nofollow" });

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      { source: "/booking/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
  // Pin the project root (avoids the "multiple lockfiles" warning when parent folders contain a package-lock.json).
  turbopack: { root: path.resolve(process.cwd()) },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  images: {
    // Temporary: originals are served from the existing production media library
    // until the salon supplies the files. Staging host (247developers.com) is deliberately NOT allowed.
    remotePatterns: [{ protocol: "https", hostname: "bellissimo.com.pk", pathname: "/wp-content/uploads/**" }],
  },
};
export default config;
