import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// drizzle-kit migrate applies what the journal lists, not what the directory holds. A migration
// written but never registered is silently skipped — 0006 shipped that way and every page using
// its tables would have failed on a fresh database. This runs in CI so it cannot recur.

const MIGRATIONS_DIR = join(import.meta.dirname, "..", "drizzle", "migrations");

interface Journal {
  entries: { idx: number; tag: string }[];
}

function checkMigrations() {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => name.replace(/\.sql$/, ""))
    .sort();

  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
  ) as Journal;
  const registered = journal.entries.map((entry) => entry.tag);

  const unregistered = files.filter((file) => !registered.includes(file));
  const missing = registered.filter((tag) => !files.includes(tag));

  const problems: string[] = [];
  if (unregistered.length > 0)
    problems.push(`Migration files not listed in _journal.json: ${unregistered.join(", ")}`);
  if (missing.length > 0)
    problems.push(`_journal.json lists missing migration files: ${missing.join(", ")}`);

  journal.entries.forEach((entry, index) => {
    if (entry.idx !== index)
      problems.push(`_journal.json entry "${entry.tag}" has idx ${entry.idx}, expected ${index}`);
  });

  if (problems.length > 0) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exitCode = 1;
    return;
  }

  console.log(`✓ ${files.length} migrations, all registered and in order.`);
}

checkMigrations();
