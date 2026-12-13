import type { NextConfig } from "next";
const workerBuild = process.env.FAENWALD_WORKER_BUILD === "1";
const config: NextConfig = {
  devIndicators: false,
  transpilePackages: workerBuild ? ["@libsql/client"] : [],
  webpack(config) {
    if (workerBuild) {
      config.resolve.alias["@libsql/client$"] = "@libsql/client/web";
    }
    return config;
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/battle-runtime/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};
export default config;
