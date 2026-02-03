import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  // Empty turbopack config to silence the warning
  turbopack: {},
};

export default nextConfig;
