import path from "node:path";
import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const apiOrigin = new URL(process.env.API_URL || "http://localhost:3140").origin;

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  poweredByHeader: false,
  async rewrites() {
    // One public origin (contract §2): browser, OAuth and CLI only talk to the web.
    // The destination is resolved at build time; rebuild when API_URL changes.
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
  async headers() {
    return securityHeaders();
  },
};

export default nextConfig;
