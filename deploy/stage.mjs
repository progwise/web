import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
console.log(
  remote(
    "IMAGE=progwise-web:" +
      tag +
      " VERSION=" +
      version +
      " docker stack deploy --resolve-image never -c - progwise-stage",
    readFileSync("deploy/stack.yml"),
  ),
);
