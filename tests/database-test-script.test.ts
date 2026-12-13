// Run: npm test
// Tests the safeguards of the two database test scripts with a stand-in for psql. No database and no
// network: the stand-in only writes down each call and gives the reply that a test asks for.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Each script, with the start of the name that it gives its database.
const SCRIPTS = [
  { name: "test-create-reservations.sh", database: "create_limits_test_" },
  { name: "test-preview-first-name.sh", database: "preview_name_test_" },
].map((script) => ({ ...script, path: fileURLToPath(new URL(`../scripts/${script.name}`, import.meta.url)) }));

// The roles exist, so the script makes none. "create database" succeeds or fails as STUB_CREATE says.
// The first file that the script applies fails, so a run that made the database stops there.
const STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"$STUB_LOG"
case "$*" in
  *'echo :HOST'*) echo stand-in ;;
  *'from pg_roles'*) echo 1 ;;
  *'create database'*) [ "$STUB_CREATE" = ok ] || { echo 'ERROR: database already exists' >&2; exit 1; } ;;
  *' -f '*) exit 1 ;;
esac
exit 0
`;

// The script gets only the variables that a test gives, so no setting of the developer's shell reaches it.
function run(script: string, env: Record<string, string>, create: "ok" | "exists" = "exists") {
  const dir = mkdtempSync(join(tmpdir(), "psql-stand-in-"));
  const log = join(dir, "calls");
  writeFileSync(join(dir, "psql"), STUB);
  chmodSync(join(dir, "psql"), 0o755);
  try {
    const { status, stderr } = spawnSync("bash", [script], {
      env: { NODE_ENV: "test", PATH: `${dir}:${process.env.PATH}`, STUB_LOG: log, STUB_CREATE: create, ...env },
      encoding: "utf8",
    });
    return { status, stderr, calls: existsSync(log) ? readFileSync(log, "utf8") : "" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const { name, database, path } of SCRIPTS) {
describe(`${name}: connection settings`, () => {
  it("refuses a list of hosts before it starts psql", () => {
    for (const PGHOST of ["/tmp/socket,db.example.com", "/tmp/a,/tmp/b", "127.0.0.1,db.example.com", "localhost,127.0.0.1"]) {
      const { status, stderr, calls } = run(path, { PGHOST });
      assert.equal(status, 2, PGHOST);
      assert.match(stderr, /Refused: PGHOST is ".*", a list of hosts/, PGHOST);
      assert.equal(calls, "", PGHOST);
    }
  });

  it("refuses a setting that can name another machine before it starts psql", () => {
    const refused: Record<string, string>[] = [
      {},
      { PGHOST: "db.example.com" },
      { PGHOST: "127.0.0.1", PGHOSTADDR: "203.0.113.5" },
      { PGHOST: "127.0.0.1", PGSERVICE: "other" },
      { PGHOST: "127.0.0.1", PGSERVICEFILE: "/tmp/services" },
    ];
    for (const env of refused) {
      const { status, stderr, calls } = run(path, env);
      assert.equal(status, 2, JSON.stringify(env));
      assert.match(stderr, /^Refused: /, JSON.stringify(env));
      assert.equal(calls, "", JSON.stringify(env));
    }
  });

  it("starts psql for one host on this machine", () => {
    for (const PGHOST of ["127.0.0.1", "::1", "localhost", "/tmp/socket"]) {
      assert.match(run(path, { PGHOST }).calls, /echo :HOST/, PGHOST);
    }
  });
});

describe(`${name}: cleanup`, () => {
  it("leaves a database that this run did not create", () => {
    const { status, calls } = run(path, { PGHOST: "127.0.0.1" }, "exists");
    assert.equal(status, 1);
    assert.match(calls, new RegExp(`create database ${database}\\d+`));
    assert.doesNotMatch(calls, /drop database/);
  });

  it("drops the database that this run created when a later step fails", () => {
    const { status, calls } = run(path, { PGHOST: "127.0.0.1" }, "ok");
    assert.equal(status, 1);
    const made = calls.match(new RegExp(`create database (${database}\\d+)`))?.[1];
    assert.ok(made, "the run created its database");
    assert.ok(calls.includes(`drop database if exists ${made} with (force)`), "the run dropped it");
    assert.ok(calls.indexOf("drop database") > calls.indexOf("create database"));
  });
});
}
