// ============================================================
// PixelMatch - Payment Tracking Service (FR-10)
// Monitor and update booking payment records.
// ============================================================

import api from "@/utils/request-service";
import {
  PAYMENT_RECORDS_URL,
  PAYMENT_DETAIL_URL,
  PAYMENT_UPDATE_STATUS_URL,
  PAYMENT_FREELANCER_URL,
} from "@/utils/constants/api-url.constant";
import { buildUrl } from "@/utils/app.utils";

/**
 * Fetches all payment records associated with the authenticated user.
 * Clients see their booking payments; photographers see received payments.
 */
export const getMyPaymentRecords = () =>
  api.get(PAYMENT_RECORDS_URL);

/**
 * Fetches details of a single payment record.
 * @param {string} paymentId
 */
export const getPaymentDetail = (paymentId) =>
  api.get(buildUrl(PAYMENT_DETAIL_URL, { id: paymentId }));

/**
 * Updates the payment status of a confirmed booking.
 * Contractors can update statuses for freelancer payments.
 * @param {string} paymentId
 * @param {{ status: string, notes?: string }} payload
 */
export const updatePaymentStatus = (paymentId, payload) =>
  api.patch(buildUrl(PAYMENT_UPDATE_STATUS_URL, { id: paymentId }), payload);

/**
 * Fetches payment records the contractor has created for a specific freelancer.
 * @param {string} freelancerId
 */
export const getFreelancerPaymentRecords = (freelancerId) =>
  api.get(buildUrl(PAYMENT_FREELANCER_URL, { freelancerId }));
