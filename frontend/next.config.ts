import path from "node:path";
import type { NextConfig } from "next";

/**
 * Cross-origin isolation lets Zama's SDK (@zama-fhe/sdk) run its FHE WASM multithreaded (SharedArrayBuffer).
 * "credentialless" keeps third-party images and fonts loading without CORP headers.
 */
const isolation = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
];

const nextConfig: NextConfig = {
  // the repo also holds contracts/ with its own lockfile: keep Turbopack rooted in the frontend
  turbopack: { root: path.join(__dirname) },
  async headers() {
    return [{ source: "/:path*", headers: isolation }];
  },
};

export default nextConfig;
