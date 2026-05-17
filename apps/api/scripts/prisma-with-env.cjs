const { spawnSync } = require("node:child_process");
const path = require("node:path");
const dotenv = require("dotenv");

const apiRoot = path.resolve(__dirname, "..");
const workspaceRoot = path.resolve(apiRoot, "..", "..");
const envPath = path.join(workspaceRoot, ".env");

dotenv.config({ path: envPath });

const prismaCli = require.resolve("prisma/build/index.js");
const result = spawnSync(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  cwd: apiRoot,
  env: process.env,
  stdio: "inherit",
});

process.exit(result.status ?? 1);
