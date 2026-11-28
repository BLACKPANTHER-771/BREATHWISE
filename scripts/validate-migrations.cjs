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

// scripts/validate-migrations.ts
var import_fs = __toESM(require("fs"));
var import_path = __toESM(require("path"));
var MIGRATIONS_DIR = import_path.default.join(process.cwd(), "supabase", "migrations");
var EXPECTED_TABLES = [
  "profiles",
  "user_preferences",
  "locations",
  "household_members",
  "rooms",
  "stations",
  "aqi_observations",
  "aqi_forecasts",
  "evidence_sources",
  "recommendations",
  "recommendation_feedback",
  "indoor_assessments",
  "impact_ledger",
  "notifications",
  "community_reports",
  "community_challenges",
  "ai_audit_log",
  "admin_roles"
];
function runValidation() {
  console.log("=== Stage 2A Static SQL Migration Validator ===\n");
  const files = [
    "20261123000001_initial_schema.sql",
    "20261123000002_rls_policies.sql",
    "20261123000003_triggers_and_seed.sql"
  ];
  let hasErrors = false;
  const fileContents = files.map((file) => {
    const fullPath = import_path.default.join(MIGRATIONS_DIR, file);
    if (!import_fs.default.existsSync(fullPath)) {
      console.error(`\u274C Migration file missing: ${file}`);
      hasErrors = true;
      return "";
    }
    return import_fs.default.readFileSync(fullPath, "utf8");
  });
  const [schemaSql, rlsSql, seedSql] = fileContents;
  console.log("1. Checking table declarations in schema...");
  for (const tbl of EXPECTED_TABLES) {
    const regex = new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`, "i");
    if (!regex.test(schemaSql)) {
      console.error(`\u274C Missing table definition: public.${tbl}`);
      hasErrors = true;
    } else {
      console.log(`  \u2713 Table public.${tbl} defined`);
    }
  }
  console.log("\n2. Checking Row Level Security on all 18 tables...");
  for (const tbl of EXPECTED_TABLES) {
    const regex = new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`, "i");
    if (!regex.test(rlsSql)) {
      console.error(`\u274C Missing RLS enable for public.${tbl}`);
      hasErrors = true;
    } else {
      console.log(`  \u2713 RLS enabled for public.${tbl}`);
    }
  }
  console.log("\n3. Checking recommendations CHECK constraints...");
  const normalizedSchema = schemaSql.replace(/\s+/g, " ");
  const categoryExpected = ["'exercise'", "'commute'", "'indoor'", "'masking'", "'routine'", "'alert'", "'outdoor-activity'", "'indoor-air'", "'health'", "'sustainable'"];
  const priorityExpected = ["'critical-safety'", "'high'", "'general'", "'medium'", "'low'"];
  const hasAllCategories = categoryExpected.every((cat) => schemaSql.includes(cat));
  const hasAllPriorities = priorityExpected.every((pri) => schemaSql.includes(pri));
  if (!hasAllCategories) {
    console.error("\u274C category CHECK constraint not expanded to include Phase 4 categories!");
    hasErrors = true;
  } else {
    console.log("  \u2713 Category constraint correctly includes all Phase 4 categories");
  }
  if (!hasAllPriorities) {
    console.error("\u274C priority CHECK constraint not expanded to include Phase 4 priorities!");
    hasErrors = true;
  } else {
    console.log("  \u2713 Priority constraint correctly includes all Phase 4 priorities");
  }
  console.log("\n4. Checking search_path isolation on SECURITY DEFINER functions...");
  const filesToCheck = [
    { name: "20261123000002_rls_policies.sql", content: rlsSql },
    { name: "20261123000003_triggers_and_seed.sql", content: seedSql }
  ];
  for (const f of filesToCheck) {
    const lines = f.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith("--")) continue;
      if (line.includes("SECURITY DEFINER")) {
        const window = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 3)).join(" ");
        if (!window.includes("SET search_path = public, pg_temp")) {
          console.error(`\u274C SECURITY DEFINER in ${f.name} around line ${i + 1} missing SET search_path = public, pg_temp: ${lines[i]}`);
          hasErrors = true;
        } else {
          console.log(`  \u2713 SECURITY DEFINER in ${f.name} line ${i + 1} has explicit search_path isolation`);
        }
      }
    }
  }
  console.log("\n5. Checking ai_audit_log RLS insertion policy...");
  const aiAuditSection = rlsSql.split("-- 17. AI Audit Log")[1]?.split("-- 18. Admin Roles")[0] || "";
  if (aiAuditSection.includes("Allow server-side audit insertion") && aiAuditSection.includes("auth.role() = 'service_role'") && !aiAuditSection.includes("auth.uid()")) {
    console.log("  \u2713 ai_audit_log insertion strictly restricted to trusted server-side (service_role only)");
  } else {
    console.error("\u274C ai_audit_log policy does not match trusted server-side restriction!");
    hasErrors = true;
  }
  console.log("\n6. Checking function execution permissions...");
  if (rlsSql.includes("REVOKE EXECUTE ON FUNCTION public.is_admin(TEXT) FROM PUBLIC;") && rlsSql.includes("GRANT EXECUTE ON FUNCTION public.is_admin(TEXT) TO anon, authenticated, service_role;")) {
    console.log("  \u2713 public.is_admin execution permissions properly restricted and granted");
  } else {
    console.error("\u274C public.is_admin missing explicit REVOKE/GRANT execution permissions!");
    hasErrors = true;
  }
  if (seedSql.includes("REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;") && seedSql.includes("GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role;")) {
    console.log("  \u2713 public.handle_new_user execution permissions strictly isolated from public RPC");
  } else {
    console.error("\u274C public.handle_new_user missing explicit REVOKE/GRANT execution permissions!");
    hasErrors = true;
  }
  console.log("\n7. Checking Safe Idempotent Backfill in migration 3...");
  const hasProfileBackfill = seedSql.includes("INSERT INTO public.profiles") && seedSql.includes("FROM auth.users") && seedSql.includes("ON CONFLICT (id) DO NOTHING;") && seedSql.includes("'BreatheWise User'");
  const hasPrefBackfill = seedSql.includes("INSERT INTO public.user_preferences") && seedSql.includes("FROM auth.users") && seedSql.includes("ON CONFLICT (user_id) DO NOTHING;");
  if (!hasProfileBackfill) {
    console.error("\u274C Missing safe idempotent profiles backfill with fallback from auth.users!");
    hasErrors = true;
  } else {
    console.log("  \u2713 Idempotent profiles backfill from auth.users present with robust null-safety fallback");
  }
  if (!hasPrefBackfill) {
    console.error("\u274C Missing safe idempotent user_preferences backfill from auth.users!");
    hasErrors = true;
  } else {
    console.log("  \u2713 Idempotent user_preferences backfill from auth.users present");
  }
  if (hasErrors) {
    console.error("\n\u274C Stage 2A Migration SQL Validation FAILED");
    process.exit(1);
  } else {
    console.log("\n\u2705 Stage 2A Migration SQL Validation PASSED with 100% compliance across all 18 tables!");
  }
}
runValidation();
