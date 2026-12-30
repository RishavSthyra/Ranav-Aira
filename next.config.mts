import type { NextConfig } from "next";
import brochure from "./data/brochure-pages.json" with { type: "json" };

const nextConfig: NextConfig = {
  // Keep the development badge away from the floating hamburger.
  devIndicators: { position: "top-right" },
  async headers() {
    return [
      {
        source: `/${encodeURIComponent(brochure.folder)}/:page*`,
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
      {
        // Edition folder + per-image SHA query revisions prevent stale artwork.
        source: "/brochures/aira-midnight-v5-updated-renders/:page*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/walkthrough": ["./data/interior-bareshell-48-plans-v2/**/plan.json"],
    "/interior-kitchen-foyer": [
      "./data/interior-bareshell-48-plans-v2/**/plan.json",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/dlhfbu3kh/image/upload/**",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/dp7bxmquq/image/upload/**",
      },
      {
        protocol: "https",
        hostname: "assets.sthyra.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cdn.sthyra.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "curly-leaf-d240.aasish.workers.dev",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;
