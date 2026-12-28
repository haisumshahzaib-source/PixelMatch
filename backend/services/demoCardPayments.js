// ============================================================
// PixelMatch - Demo card payments (PAYMENTS_MODE=demo)
// Behaves like Stripe test mode without a Stripe account: the app shows a
// card form, and the server decides the outcome from Stripe's published test
// card numbers. Real card numbers are refused, card data is never stored
// (only brand + last 4), and the mode is blocked in production.
// ============================================================

// Stripe test cards and the outcome Stripe gives them.
const TEST_CARDS = {
  "4242424242424242": { outcome: "succeeded", brand: "visa" },
  "4000056655665556": { outcome: "succeeded", brand: "visa" },
  "5555555555554444": { outcome: "succeeded", brand: "mastercard" },
  "2223003122003222": { outcome: "succeeded", brand: "mastercard" },
  "378282246310005": { outcome: "succeeded", brand: "amex" },
  "4000000000000002": { outcome: "declined", code: "card_declined", message: "Your card was declined." },
  "4000000000009995": { outcome: "declined", code: "insufficient_funds", message: "Your card has insufficient funds." },
  "4000000000009987": { outcome: "declined", code: "lost_card", message: "Your card was declined." },
  "4000000000000069": { outcome: "declined", code: "expired_card", message: "Your card has expired." },
  "4000000000000127": { outcome: "declined", code: "incorrect_cvc", message: "Your card's security code is incorrect." },
  "4000000000000119": { outcome: "declined", code: "processing_error", message: "An error occurred while processing your card. Try again in a little bit." },
};

const luhnValid = (digits) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return digits.length >= 12 && sum % 10 === 0;
};

const brandOf = (digits) => {
  if (/^4/.test(digits)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "mastercard";
  if (/^3[47]/.test(digits)) return "amex";
  return "card";
};

/**
 * Decide the outcome of a demo card charge, as Stripe test mode would.
 * @returns {{ ok: boolean, code?: string, message?: string, brand?: string, last4?: string }}
 */
const evaluateDemoCard = ({ cardNumber, expMonth, expYear, cvc }, now = new Date()) => {
  const digits = String(cardNumber || "").replace(/\D/g, "");
  if (!luhnValid(digits)) return { ok: false, code: "incorrect_number", message: "Your card number is invalid." };

  const month = Number(expMonth);
  let year = Number(expYear);
  if (year < 100) year += 2000;
  if (!(month >= 1 && month <= 12) || !year) {
    return { ok: false, code: "invalid_expiry", message: "Your card's expiration date is invalid." };
  }
  const endOfMonth = new Date(Date.UTC(year, month, 1));
  if (endOfMonth <= now) return { ok: false, code: "expired_card", message: "Your card's expiration date is in the past." };

  const brand = TEST_CARDS[digits]?.brand || brandOf(digits);
  const cvcLength = brand === "amex" ? 4 : 3;
  if (!new RegExp(`^\\d{${cvcLength}}$`).test(String(cvc || ""))) {
    return { ok: false, code: "invalid_cvc", message: "Your card's security code is invalid." };
  }

  const card = TEST_CARDS[digits];
  if (!card) {
    // Like Stripe test mode: a real card number is never accepted here.
    return { ok: false, code: "live_card_in_demo", message: "Your card was declined. This is a demo payment: use a test card such as 4242 4242 4242 4242." };
  }
  const last4 = digits.slice(-4);
  if (card.outcome !== "succeeded") return { ok: false, code: card.code, message: card.message, brand, last4 };
  return { ok: true, brand, last4 };
};

module.exports = { evaluateDemoCard, TEST_CARDS, luhnValid };
