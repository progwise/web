import { validateStore } from "../server/knowledge.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const [tag, version] = process.argv.slice(2);
if (![tag, version].every((v) => v && /^[a-z0-9-]+$/.test(v)))
  throw Error("Provide image tag and secret version");
const env = parseEnv(readFileSync(".env", "utf8"));
if (env.CALENDAR_OWNER !== "michael.vogt@progwise.net")
  throw Error("Unexpected owner");
const manager = "gai-node-manager-001";
function remote(command, input) {
  const result = spawnSync(
    "ssh",
    [
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=yes",
      manager,
      command,
    ],
    { input, encoding: "utf8" },
  );
  if (result.status !== 0) throw Error(result.stderr || "SSH failed");
  return result.stdout.trim();
}
const existing = remote("docker secret ls --format '{{.Name}}'").split("\n");
for (const field of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) {
  const name = "progwise_web_" + field.toLowerCase() + "_" + version;
  const value = env["GOOGLE_" + field];
  if (!value) throw Error("Missing " + field);
  if (!existing.includes(name))
    remote("docker secret create " + name + " -", value);
}
const aiVersion = process.argv[4];
if (aiVersion && !/^[a-z0-9-]+$/.test(aiVersion))
  throw Error("Invalid AI secret version");
let store = "";
if (aiVersion) {
  store = validateStore(
    process.env.OPENAI_VECTOR_STORE_ID ??
      parseEnv(readFileSync(".env.local", "utf8")).OPENAI_VECTOR_STORE_ID,
  );
  const name = "progwise_web_openai_" + aiVersion;
  if (!existing.includes(name)) {
    const key = parseEnv(readFileSync(".env.local", "utf8")).OPENAI_API_KEY;
    if (!key?.startsWith("sk-")) throw Error("Missing OpenAI key");
    remote("docker secret create " + name + " -", key);
  }
}
// Render the optional overlay locally. The compose configuration contains only secret names.
const files = [
  "-c",
  "deploy/stack.yml",
  ...(aiVersion ? ["-c", "deploy/ai.yml"] : []),
];
const config = spawnSync("docker", ["stack", "config", ...files], {
  env: {
    ...process.env,
    IMAGE: "progwise-web:" + tag,
    VERSION: version,
    OPENAI_VECTOR_STORE_ID: store,
    AI_VERSION: aiVersion ?? "",
    BUSINESS_DOMAINS:
      aiVersion && existsSync(".env.local")
        ? (parseEnv(readFileSync(".env.local", "utf8")).BUSINESS_DOMAINS ?? "")
        : "",
  },
  encoding: "utf8",
});
if (config.status !== 0)
  throw Error(config.stderr || "Stack configuration failed");
console.log(
  remote(
    "docker stack deploy --resolve-image never -c - progwise-stage",
    config.stdout,
  ),
);
