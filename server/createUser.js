/* eslint-env node */
// Run with Node, passing the account email as argv[2] and password on stdin.
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { hashPassword, usersTable } from "./teamAuth.js";

import { adminsTable } from "./projects.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!/^\S+@\S+\.\S+$/.test(email || ""))
  throw new Error("Provide an email address.");
const pool = new Pool({ connectionString: process.env.DRAWDB_DATABASE_URL });
try {
  await pool.query(usersTable);
  if (process.argv[3] === "--grant-system-admin") {
    await pool.query(adminsTable);
    await pool.query(
      "INSERT INTO drawdb_system_admins VALUES ($1) ON CONFLICT DO NOTHING",
      [email],
    );
    console.log("System administrator granted.");
  } else {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const password = Buffer.concat(chunks)
      .toString()
      .replace(/\r?\n$/, "");
    if (password.length < 12 || Buffer.byteLength(password) > 1024)
      throw new Error("Use at least 12 characters and at most 1024 bytes.");
    const salt = randomBytes(16).toString("hex");
    const hash = await hashPassword(password, salt, 64);

    await pool.query("INSERT INTO drawdb_users VALUES ($1,$2,$3)", [
      email,
      salt,
      hash.toString("hex"),
    ]);
    console.log("Team account created.");
  }
} finally {
  await pool.end();
}
