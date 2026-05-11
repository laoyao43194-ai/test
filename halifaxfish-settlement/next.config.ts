import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {},
  transpilePackages: ["jspdf", "jspdf-autotable"],
};

export default nextConfig;
