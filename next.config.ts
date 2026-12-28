import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The walkable house is a self-contained static page in public/walkthrough.
  async rewrites() {
    return [{ source: "/walkthrough", destination: "/walkthrough/index.html" }];
  },
  async headers() {
    return [
      {
        source: "/walkthrough/a/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
