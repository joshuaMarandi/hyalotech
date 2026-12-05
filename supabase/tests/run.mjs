// Runs tests/*.test.sql against a fresh database (see db.mjs). Each test file
// runs in a transaction that is rolled back. Assertions raise exceptions;
// "ok" notices are counted. Usage: cd supabase && npm test
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { here, root, sqlFiles, withDatabase } from "./db.mjs";

let failed = 0;
let passed = 0;

try {
  await withDatabase(async (client, { run }) => {
    console.log("Migrations and seeds applied.");
    const notices = [];
    client.on("notice", (n) => notices.push(n.message));
    await run(join(here, "helpers.sql"));

    for (const f of sqlFiles(here, (n) => n.endsWith(".test.sql"))) {
      notices.length = 0;
      const name = f.replace(here, "").slice(1);
      try {
        await client.query("begin");
        await client.query(readFileSync(f, "utf8"));
        await client.query("rollback");
        const oks = notices.filter((m) => m.startsWith("ok "));
        passed += oks.length;
        console.log(`PASS ${name} (${oks.length} assertions)`);
      } catch (e) {
        await client.query("rollback").catch(() => {});
        failed++;
        console.log(`FAIL ${name}\n  ${e.message}${e.where ? `\n  at ${e.where}` : ""}`);
      }
    }

    // The demo seed must keep applying cleanly as the schema evolves.
    try {
      await client.query("begin");
      for (const f of sqlFiles(join(root, "seed", "demo"))) await run(f);
      const { rows } = await client.query(
        "select (select count(*) from public.farmers)::int as farmers, (select count(*) from public.farm_plots)::int as farms, (select round(avg(abs(boundary_area_ha - size_ha) / size_ha) * 100, 2) from public.farm_plots)::float as area_error_pct, (select count(*) from public.soil_samples)::int as samples, (select count(*) from public.soil_samples where status = 'approved')::int as approved",
      );
      await client.query("rollback");
      console.log(`PASS demo seed (${rows[0].farmers} farmers, ${rows[0].farms} farms, boundary area within ${rows[0].area_error_pct}% of size, ${rows[0].samples} soil samples, ${rows[0].approved} approved)`);
    } catch (e) {
      await client.query("rollback").catch(() => {});
      failed++;
      console.log(`FAIL demo seed\n  ${e.message}`);
    }
  });
} catch (e) {
  failed++;
  console.error(e.message);
}

console.log(failed ? `\n${failed} test file(s) failed, ${passed} assertions passed.` : `\nAll tests passed: ${passed} assertions.`);
process.exitCode = failed ? 1 : 0;
