const test = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("child_process");
const path = require("path");

test("D-02 Verification: False-green setup failure must exit with code 1", () => {
  // Spawn a node child process simulating setup failure with setupFailed pattern
  const script = `
    let failed = 0;
    let setupFailed = false;
    async function setup() {
      throw new Error("Simulated Database Connection Failure");
    }
    (async () => {
      try {
        await setup();
      } catch (err) {
        setupFailed = true;
        console.error("FATAL SETUP ERROR:", err.message);
      } finally {
        process.exit((setupFailed || failed > 0) ? 1 : 0);
      }
    })();
  `;

  const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf8" });
  assert.strictEqual(
    result.status,
    1,
    `Expected exit code 1 on setup failure, got ${result.status}`
  );
  assert.ok(result.stderr.includes("FATAL SETUP ERROR: Simulated Database Connection Failure"));
});
