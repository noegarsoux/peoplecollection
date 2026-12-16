import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Le SDK Cursor embarque ses propres binaires : on le laisse hors du bundle.
  serverExternalPackages: ["@cursor/sdk"],
  experimental: { serverActions: { bodySizeLimit: "8mb" } },
};

export default nextConfig;
