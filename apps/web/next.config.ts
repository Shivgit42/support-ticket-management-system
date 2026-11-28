import { config } from "dotenv";
import type { NextConfig } from "next";
import { resolve } from "node:path";

const workspaceRoot = resolve(__dirname, "../..");
config({ path: resolve(workspaceRoot, ".env"), quiet: true });

const apiOrigin = new URL(process.env.API_ORIGIN ?? "http://127.0.0.1:4000").origin;
const nextConfig: NextConfig = {
  transpilePackages: ["@relay/contracts"],
  poweredByHeader: false,
  devIndicators: false,
  ...(process.env.NEXT_STANDALONE === "true"
    ? { output: "standalone", outputFileTracingRoot: workspaceRoot }
    : {}),
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
