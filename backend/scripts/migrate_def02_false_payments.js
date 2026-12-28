const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Payment = require("../models/Payment");
const Booking = require("../models/Booking");
const User = require("../models/User");

async function run() {
  const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/pixelmatch";
  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB:", mongoUri);

  // 1. Locate the 14 false rows
  const query = {
    $or: [
      { notes: "Auto-generated Initial Deposit" },
      { status: "paid", paidAt: null }
    ]
  };
  const falseRows = await Payment.find(query).lean();
  console.log(`Found ${falseRows.length} false payment rows targeted for DEF-02 correction.`);

  // 2. Export backup
  const exportDir1 = path.resolve(__dirname, "../../docs");
  const exportDir2 = path.resolve(__dirname, "../run-logs");
  fs.mkdirSync(exportDir1, { recursive: true });
  fs.mkdirSync(exportDir2, { recursive: true });

  const exportPath1 = path.join(exportDir1, "false_payments_export.json");
  const exportPath2 = path.join(exportDir2, "false_payments_export.json");

  fs.writeFileSync(exportPath1, JSON.stringify(falseRows, null, 2), "utf8");
  fs.writeFileSync(exportPath2, JSON.stringify(falseRows, null, 2), "utf8");
  console.log(`Exported ${falseRows.length} rows to:\n  - ${exportPath1}\n  - ${exportPath2}`);

  // 3. Reference check
  console.log("\nVerifying references for each row:");
  const refAudit = [];
  for (const row of falseRows) {
    const booking = row.booking ? await Booking.findById(row.booking).select("_id eventType status client contractor").lean() : null;
    const payer = row.payer ? await User.findById(row.payer).select("_id fullName role").lean() : null;
    const payee = row.payee ? await User.findById(row.payee).select("_id fullName role").lean() : null;

    refAudit.push({
      paymentId: row._id.toString(),
      amount: row.amount,
      notes: row.notes,
      bookingFound: !!booking,
      bookingDetails: booking ? { id: booking._id, status: booking.status, eventType: booking.eventType } : null,
      payerFound: !!payer,
      payerName: payer ? payer.fullName : null,
      payeeFound: !!payee,
      payeeName: payee ? payee.fullName : null,
    });
  }
  console.log(JSON.stringify(refAudit, null, 2));

  // 4. Correct to 'unpaid'
  const ids = falseRows.map((r) => r._id);
  const updateResult = await Payment.updateMany(
    { _id: { $in: ids } },
    {
      $set: {
        status: "unpaid",
        notes: "Initial Deposit (Corrected to unpaid via DEF-02 migration)",
      },
    }
  );
  console.log(`\nUpdated ${updateResult.modifiedCount} rows to status: 'unpaid'.`);

  // 5. Verification check
  const remainingPaid = await Payment.countDocuments({ status: "paid" });
  const unpaidCount = await Payment.countDocuments({ _id: { $in: ids }, status: "unpaid" });
  console.log(`Verification: Remaining 'paid' rows: ${remainingPaid}, Corrected 'unpaid' rows: ${unpaidCount}`);

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
