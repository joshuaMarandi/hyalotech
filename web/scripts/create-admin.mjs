#!/usr/bin/env node
// Create (or promote) the first Super Admin or Admin account.
//
// Run from web/ in Git Bash:   npm run create-admin
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
// Nothing is written to the repository; keep the credentials in the secure
// handover document, never in git.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { createClient } from "@supabase/supabase-js";

const ROLES = ["super_admin", "admin"];

function loadEnv() {
  const file = path.resolve(process.cwd(), ".env.local");
  // On the server the values come from the environment (docs/deployment.md).
  if (!fs.existsSync(file)) {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return;
    fail(`No .env.local in ${process.cwd()}. Run this from the web folder.`);
  }
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function fail(message) {
  console.error(`\nError: ${message}`);
  process.exit(1);
}

function generatePassword() {
  // 16 characters, always containing a letter and a digit (matches the app's rules).
  const raw = crypto.randomBytes(12).toString("base64url").slice(0, 14);
  return `${raw}a${crypto.randomInt(10)}`;
}

async function main() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local.");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const email = (await rl.question("Email: ")).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("That is not a valid email address.");
  const fullName = (await rl.question("Full name: ")).trim();
  if (!fullName) fail("Full name is required.");
  const roleAnswer = (await rl.question("Role [super_admin]/admin: ")).trim() || "super_admin";
  if (!ROLES.includes(roleAnswer)) fail(`Role must be one of: ${ROLES.join(", ")}.`);
  let password = await rl.question("Password (leave empty to generate one; typing is visible): ");
  rl.close();
  const generated = password === "";
  if (generated) password = generatePassword();
  if (password.length < 10 || password.length > 72 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    fail("Password must be 10 to 72 characters and contain a letter and a digit.");
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // The database must already have the migrations applied.
  const { data: role, error: roleError } = await admin.from("roles").select("id, key").eq("key", roleAnswer).maybeSingle();
  if (roleError) fail(`Could not read public.roles (${roleError.message}). Run scripts/db-migrate.sh and scripts/db-seed.sh first.`);
  if (!role) fail(`Role "${roleAnswer}" not found. Run scripts/db-migrate.sh first.`);

  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  let userId;
  if (existing) {
    userId = existing.id;
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      app_metadata: { role: roleAnswer },
      user_metadata: { full_name: fullName },
    });
    if (error) fail(`Could not update the existing user: ${error.message}`);
    console.log("\nUser already existed: password reset and role updated.");
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: roleAnswer },
      user_metadata: { full_name: fullName },
    });
    if (error || !data.user) fail(`Could not create the user: ${error?.message ?? "unknown error"}`);
    userId = data.user.id;
    console.log("\nUser created.");
  }

  // The sign-up trigger creates the profile; make sure role, name and status are right.
  const { error: profileError } = await admin
    .from("profiles")
    .update({ role_id: role.id, full_name: fullName, is_active: true, deleted_at: null })
    .eq("id", userId);
  if (profileError) fail(`User exists but the profile could not be updated: ${profileError.message}`);

  console.log(`  Email: ${email}`);
  console.log(`  Role:  ${roleAnswer}`);
  if (generated) console.log(`  Password: ${password}\n  Store it in the secure handover document now; it is not shown again.`);
  console.log("\nSign in at the web app's /login page.");
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
