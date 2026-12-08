import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Bestanden worden via een serveractie opgeladen: ruimte voor 25 MB plus formulierrand.
    serverActions: { bodySizeLimit: "26mb" },
  },
};

export default nextConfig;
