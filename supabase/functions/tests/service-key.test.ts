import { serviceKey } from "../_shared/service-key.ts";

const cases: [string, string | undefined, string][] = [
  ["the default secret key", '{"other":"sb_secret_other","default":"sb_secret_main"}', "sb_secret_main"],
  ["another secret key", '{"other":"sb_secret_other"}', "sb_secret_other"],
  ["the old key when there is no secret key", "{}", "old-key"],
  ["the old key when the value is not JSON", "nope", "old-key"],
  ["the old key when the value is null", "null", "old-key"],
  ["the old key when the name is not set", undefined, "old-key"],
];
for (const [name, value, expected] of cases) {
  Deno.test(`serviceKey gives ${name}`, () => {
    const before = [Deno.env.get("SUPABASE_SECRET_KEYS"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")];
    try {
      Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "old-key");
      if (value === undefined) Deno.env.delete("SUPABASE_SECRET_KEYS");
      else Deno.env.set("SUPABASE_SECRET_KEYS", value);
      if (serviceKey() !== expected) throw Error(`expected ${expected}`);
    } finally {
      ["SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"].forEach((key, i) => {
        const old = before[i];
        if (old === undefined) Deno.env.delete(key);
        else Deno.env.set(key, old);
      });
    }
  });
}
