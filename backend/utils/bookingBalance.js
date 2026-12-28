// ============================================================
// PixelMatch - Booking payment balance
// One place that answers "how much was agreed, paid, held, released,
// refunded, and what is still owed" for a booking. Clients can pay in
// installments; every screen shows the same numbers from here.
// ============================================================

const Payment = require("../models/Payment");
const { PAYMENT_STATUS } = require("./constants");

// Money the client has actually paid and not had refunded.
const COLLECTED = [PAYMENT_STATUS.HELD_IN_ESCROW, PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID];

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * @param {Object} booking Booking document (needs _id, agreedPrice/totalAmount)
 * @param {Array} [payments] Payments of this booking; loaded if omitted
 */
async function computeBookingBalance(booking, payments) {
  const list = payments || (await Payment.find({ booking: booking._id }).lean());
  const clientPayments = list.filter((p) => !p.paymentType || p.paymentType === "client_to_contractor");

  const sum = (statuses) => round2(clientPayments
    .filter((p) => statuses.includes(String(p.status).toLowerCase()))
    .reduce((acc, p) => acc + Number(p.amount || 0), 0));

  const agreed = round2(Number(booking.agreedPrice) || Number(booking.totalAmount) || 0);
  const paid = sum(COLLECTED);
  const inEscrow = sum([PAYMENT_STATUS.HELD_IN_ESCROW]);
  const released = sum([PAYMENT_STATUS.RELEASED, PAYMENT_STATUS.PAID]);
  const refunded = sum([PAYMENT_STATUS.REFUNDED]);
  const remaining = agreed > 0 ? round2(Math.max(agreed - paid, 0)) : 0;

  return {
    agreed,
    paid,
    inEscrow,
    released,
    refunded,
    remaining,
    isFullyPaid: agreed > 0 && remaining <= 0,
    percentPaid: agreed > 0 ? Math.min(100, Math.round((paid / agreed) * 100)) : 0,
  };
}

module.exports = { computeBookingBalance, COLLECTED };
