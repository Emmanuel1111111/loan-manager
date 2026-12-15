import { stdin, stdout } from "node:process";
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { closeDatabase, database, hashPassword } from "../src/lib/plms/database.server";

function readSecret(prompt: string): Promise<string> {
  if (!stdin.isTTY) throw new Error("Run this command in an interactive terminal.");

  emitKeypressEvents(stdin);
  const wasRaw = stdin.isRaw;
  stdin.setRawMode(true);
  stdin.resume();
  stdout.write(prompt);

  return new Promise((resolve, reject) => {
    const characters: string[] = [];

    function finish() {
      stdin.off("keypress", onKeypress);
      stdin.setRawMode(wasRaw);
      stdout.write("\n");
    }

    function onKeypress(character: string, key: { ctrl?: boolean; name?: string }) {
      if (key.ctrl && key.name === "c") {
        finish();
        reject(new Error("Password reset cancelled."));
      } else if (key.name === "return" || key.name === "enter") {
        finish();
        resolve(characters.join(""));
      } else if (key.name === "backspace") {
        characters.pop();
      } else if (character && !key.ctrl) {
        characters.push(character);
      }
    }

    stdin.on("keypress", onKeypress);
  });
}

async function resetAdminPassword() {
  const sql = database();
  const prompt = createInterface({ input: stdin, output: stdout });

  try {
    const accounts = await sql<{ id: string; email: string; role: string }[]>`
      select id::text as id, email, role from plms.users order by email
    `;
    if (accounts.length === 0) throw new Error("No staff accounts were found.");

    const administrators = accounts.filter((account) => account.role === "admin");
    const candidates = administrators.length > 0 ? administrators : accounts;
    const promoting = administrators.length === 0;
    stdout.write(
      promoting
        ? "No administrator accounts found. Existing staff accounts:\n"
        : "Administrator accounts:\n",
    );
    for (const account of candidates)
      stdout.write(`  ${account.email}${promoting ? ` (${account.role})` : ""}\n`);

    const email = (await prompt.question("Email to reset: ")).trim().toLowerCase();
    const account = candidates.find((candidate) => candidate.email === email);
    if (!account) throw new Error("That email is not an available account.");

    if (promoting) {
      const confirmation = await prompt.question(
        `Type PROMOTE to make ${email} an administrator: `,
      );
      if (confirmation.trim() !== "PROMOTE") throw new Error("Administrator promotion cancelled.");
    }
    prompt.close();

    const password = await readSecret("New password (at least 12 characters): ");
    if (password.length < 12) throw new Error("Password must be at least 12 characters.");

    const confirmation = await readSecret("Confirm new password: ");
    if (password !== confirmation) throw new Error("Passwords do not match.");

    await sql.begin(async (transaction) => {
      const updated = await transaction<{ id: string }[]>`
        update plms.users
        set role = 'admin', password_hash = ${hashPassword(password)},
            must_change_password = false, password_changed_at = now()
        where id = ${account.id}::uuid and role = ${account.role}
        returning id::text as id
      `;
      const administrator = updated[0];
      if (!administrator) throw new Error("Administrator account was not found.");

      await transaction`delete from plms.sessions where user_id = ${administrator.id}::uuid`;
    });

    stdout.write(`Password reset for ${email}. Sign in with the new password.\n`);
  } finally {
    prompt.close();
    await closeDatabase();
  }
}

void resetAdminPassword().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not reset the password.");
  process.exitCode = 1;
});
