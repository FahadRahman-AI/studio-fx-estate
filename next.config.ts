import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The walkable house is a self-contained static page in public/walkthrough.
  async rewrites() {
    return [
      { source: "/walkthrough", destination: "/walkthrough/index.html" },
      { source: "/waterfront", destination: "/waterfront/index.html" },
      { source: "/bosphorous", destination: "/bosphorous/index.html" },
    ];
  },
  async headers() {
    return [
      {
        source: "/bosphorous/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/bosphorous/a/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/waterfront/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/waterfront/a/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/walkthrough/a/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
