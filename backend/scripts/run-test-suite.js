#!/usr/bin/env node

/*
 * Runs PixelMatch's mixed test collection safely.
 *
 * Several legacy suites are standalone Node programs and call process.exit,
 * while newer suites use node:test. Running all of them in one node --test
 * process can leave sockets/database handles open or hide setup failures.
 * Each file therefore gets an isolated child process and a hard timeout.
 */

const { spawn } = require("node:child_process");
const path = require("node:path");
const dns = require("node:dns");
try { dns.setServers(["8.8.8.8", "1.1.1.1"]); } catch (e) {}

const suite = [
  "tests/ai.test.js",
  "tests/test_setup_failure_exit.test.js",
  "tests/adminBookings.test.js",
  "tests/booking.test.js",
  "tests/slot_hold_parallel.test.js",
  "tests/audit_log_admin_mutations.test.js",
  "tests/availability.test.js",
  "tests/search.test.js",
  "tests/category_collection_integration.test.js",
  "tests/testimonial.test.js",
  "tests/testimonial_admin_guard.test.js",
  "tests/payment.test.js",
  "tests/payment_controlled_transitions.test.js",
  "tests/dec14_payment_mock_safety.test.js",
  "tests/dec09_chat_lifecycle.test.js",
  "tests/auth_sweep_part2.test.js",
  "tests/moodBoard.test.js",
  "tests/chat.test.js",
  "tests/chat_inbox.test.js",
  "tests/chat_photo_sort.test.js",
  "tests/printStore.test.js",
  "tests/forgot_password.test.js",
  "tests/security.test.js",
  "tests/phase2_photographer_profile_verification.test.js",
  "tests/phase3_availability.test.js",
  "tests/phase4_search_landing.test.js",
  "tests/phase5_booking_calendar_team.test.js",
  "tests/phase6_moodboard_ai.test.js",
  "tests/phase7_chat_notifications.test.js",
  "tests/phase8_payments_ledger.test.js",
  "tests/phase9_albums_reviews_store.test.js",
  "tests/album_delivery_sort.test.js",
  "tests/photo_classifier.test.js",
  "tests/google_token_login.test.js",
  "tests/seed_and_demo_cleanup.test.js",
  "tests/demo_card_payment.test.js",
  "tests/payment_installments.test.js",
  "tests/booking_live_updates.test.js",
  "tests/notification_live.test.js",
  "tests/feed_live_updates.test.js",
  "tests/booking_lifecycle_feedback.test.js",
  "tests/demo_login.test.js",
  "tests/ensure_accounts_freelancer.test.js",
  "tests/seed_avatars.test.js",
  "tests/dev_env_guard.test.js",
  "tests/password_reset_email_fallback.test.js",
  "tests/signup_then_login.test.js",
  "tests/password_whitespace.test.js",
  "tests/user_fullname.test.js",
  "tests/photographer_profile_repair.test.js",
  "tests/reviews_and_reschedule.test.js",
  "tests/multi_day_booking.test.js",
  "tests/freelancer_accept_flow.test.js",
  "tests/social_saved_posts.test.js",
  "tests/phase10_complaints_admin_analytics.test.js",
  "tests/phase12_hardening_qa.test.js",
  "tests/phase13_deployment_readiness.test.js",
];

const timeoutMs = Number(process.env.TEST_FILE_TIMEOUT_MS || 120000);

function run(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file], {
      cwd: path.resolve(__dirname, ".."),
      // Keep test-only payment/AI behavior isolated from the caller's shell
      // environment while production code still requires explicit live mode.
      env: { ...process.env, NODE_ENV: process.env.NODE_ENV || "test", PAYMENTS_MODE: process.env.PAYMENTS_MODE || "test" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let output = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 2000).unref();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      output += chunk;
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
      process.stderr.write(chunk);
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ file, code: code ?? 1, signal, timedOut, output });
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ file, code: 1, signal: null, timedOut: false, output: error.stack });
    });
  });
}

(async () => {
  const failures = [];
  for (const file of suite) {
    console.log(`\n===== ${file} =====`);
    const result = await run(file);
    if (result.timedOut || result.code !== 0) {
      failures.push(result);
      console.error(
        `FAILED: ${file} (exit=${result.code}, signal=${result.signal || "none"}, timeout=${result.timedOut})`
      );
    } else {
      console.log(`PASSED: ${file}`);
    }
  }

  console.log(`\nSuite summary: ${suite.length - failures.length}/${suite.length} files passed.`);
  if (failures.length) {
    console.error("Failed files:");
    for (const failure of failures) console.error(`- ${failure.file}`);
    process.exitCode = 1;
  }
})();
