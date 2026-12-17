// Creates a hand-written drizzle migration whose snapshot matches src/db/schema.ts.
// `drizzle-kit generate --custom` copies the previous snapshot, so the next `db:generate` would re-emit the change;
// this replaces that snapshot with one serialized from the current schema. Usage: node scripts/custom-migration.mjs <name> <file.sql>
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [name, sqlFile] = process.argv.slice(2);
if (!name || !sqlFile) throw new Error("Usage: node scripts/custom-migration.mjs <name> <file.sql>");
const out = "src/db/migrations";
const kit = (...args) => execFileSync("npx", ["drizzle-kit", "generate", ...args], { stdio: "inherit" });

kit("--config=drizzle.config.ts", "--custom", `--name=${name}`);
const { entries } = JSON.parse(readFileSync(join(out, "meta/_journal.json"), "utf8"));
const { tag, idx } = entries.at(-1);
const snapshotPath = join(out, `meta/${String(idx).padStart(4, "0")}_snapshot.json`);

// A generate into an empty folder has no previous snapshot, so it serializes the whole schema without rename prompts.
const scratch = mkdtempSync(join(tmpdir(), "drizzle-"));
try {
  writeFileSync(join(scratch, "config.mjs"), `export default { out: ${JSON.stringify(scratch + "/out")}, schema: "./src/db/schema.ts", dialect: "postgresql" };`);

  kit(`--config=${join(scratch, "config.mjs")}`);
  const fresh = JSON.parse(
    readFileSync(
      join(
        scratch,
        "out/meta",
        readdirSync(join(scratch, "out/meta")).find((file) => file.endsWith("_snapshot.json")),
      ),
      "utf8",
    ),
  );

  const custom = JSON.parse(readFileSync(snapshotPath, "utf8"));
  writeFileSync(snapshotPath, JSON.stringify({ ...fresh, id: custom.id, prevId: custom.prevId }, null, 2) + "\n");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

writeFileSync(join(out, `${tag}.sql`), readFileSync(sqlFile, "utf8"));
console.info(`Wrote ${tag}.sql with a snapshot of the current schema`);
