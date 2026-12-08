import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Bestanden worden via een serveractie opgeladen: tot 100 MB bijlagen per keer
    // (elk bestand max. 25 MB, zie kern/logboek.ts) plus formulierrand.
    serverActions: { bodySizeLimit: "101mb" },
  },
};

export default nextConfig;
