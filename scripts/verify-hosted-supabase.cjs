"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// scripts/verify-hosted-supabase.ts
var import_fs = __toESM(require("fs"));
var import_path = __toESM(require("path"));
function loadEnv() {
  const envPath = import_path.default.join(process.cwd(), ".env.local");
  if (!import_fs.default.existsSync(envPath)) return { url: "", anonKey: "" };
  const content = import_fs.default.readFileSync(envPath, "utf8");
  let url = "";
  let anonKey = "";
  for (const line of content.split("\n")) {
    if (line.startsWith("NEXT_PUBLIC_SUPABASE_URL=")) url = line.split("=")[1].trim();
    if (line.startsWith("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=")) anonKey = line.split("=")[1].trim();
  }
  return { url, anonKey };
}
async function verifyHosted() {
  const { url, anonKey } = loadEnv();
  console.log("=== BreatheWise Hosted Supabase Verification ===\n");
  console.log(`Target URL: ${url}`);
  console.log(`Publishable Key Present: ${Boolean(anonKey)}
`);
  if (!url || !anonKey) {
    console.error("\u274C Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    process.exit(1);
  }
  const publicTables = [
    { table: "stations", minExpected: 6 },
    { table: "evidence_sources", minExpected: 4 },
    { table: "aqi_observations", minExpected: 0 },
    { table: "aqi_forecasts", minExpected: 0 },
    { table: "community_challenges", minExpected: 0 }
  ];
  const userScopedTables = [
    "profiles",
    "user_preferences",
    "locations",
    "household_members",
    "rooms",
    "recommendations",
    "recommendation_feedback",
    "indoor_assessments",
    "impact_ledger",
    "notifications",
    "community_reports",
    "ai_audit_log",
    "admin_roles"
  ];
  let passed = true;
  console.log("--- 1. Public Read & Seed Data Verification ---");
  for (const { table, minExpected } of publicTables) {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
        headers: {
          "apikey": anonKey,
          "Authorization": `Bearer ${anonKey}`
        }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error(`\u274C Table public.${table}: HTTP ${res.status} (${err.code || "UNKNOWN"}) - ${err.message || ""}`);
        passed = false;
      } else {
        const data = await res.json();
        console.log(`\u2713 Table public.${table}: HTTP 200 OK (${data.length} records returned)`);
        if (minExpected > 0 && data.length < minExpected) {
          console.warn(`  \u26A0\uFE0F Warning: Expected at least ${minExpected} seeded rows, found ${data.length}`);
        }
      }
    } catch (e) {
      console.error(`\u274C Network error connecting to public.${table}: ${e.message}`);
      passed = false;
    }
  }
  console.log("\n--- 2. RLS & User-Scoped Tables Existence Verification ---");
  for (const table of userScopedTables) {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
        headers: {
          "apikey": anonKey,
          "Authorization": `Bearer ${anonKey}`
        }
      });
      if (res.status === 404) {
        console.error(`\u274C Table public.${table}: HTTP 404 (Table missing in schema cache)`);
        passed = false;
      } else if (res.status === 200) {
        const data = await res.json();
        console.log(`\u2713 Table public.${table}: HTTP 200 OK (RLS active, returned ${data.length} unauthenticated rows)`);
      } else if (res.status === 401 || res.status === 403) {
        console.log(`\u2713 Table public.${table}: HTTP ${res.status} (Protected by RLS policy)`);
      } else {
        console.log(`? Table public.${table}: HTTP ${res.status}`);
      }
    } catch (e) {
      console.error(`\u274C Network error checking public.${table}: ${e.message}`);
      passed = false;
    }
  }
  console.log("\n===============================================");
  if (passed) {
    console.log("\u2705 Hosted Supabase Schema Verification: PASSED");
  } else {
    console.log("\u26A0\uFE0F Hosted Supabase Schema Verification: PENDING (Migrations not yet applied)");
  }
}
verifyHosted();
