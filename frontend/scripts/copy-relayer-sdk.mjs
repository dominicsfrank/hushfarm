// Serve the Zama relayer SDK as static files instead of bundling it (Turbopack stalls on its WASM workers).
// The bundle resolves its WASM and worker from the site root, so they go straight into public/.
// Runs before `dev` and `build`; the copies are git-ignored.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const bundle = join(dirname(require.resolve("@zama-fhe/relayer-sdk/package.json")), "bundle");
const out = join(dirname(new URL(import.meta.url).pathname), "..", "public");
mkdirSync(out, { recursive: true });
for (const f of ["relayer-sdk-js.js", "workerHelpers.js", "tfhe_bg.wasm", "kms_lib_bg.wasm"]) copyFileSync(join(bundle, f), join(out, f));
console.log("relayer SDK copied to public/");
