/**
 * Payment & Escrow API Client (FR-10)
 */

import apiClient from './axiosClient';

export interface PaymentData {
  _id: string;
  booking: string | { _id: string; title?: string; eventType?: string; eventDate?: string };
  payer: string | { _id: string; fullName: string; email: string };
  payee: string | { _id: string; fullName: string; email: string };
  paymentType: 'client_to_contractor' | 'contractor_to_freelancer';
  amount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'refunded' | 'held_in_escrow' | 'released';
  notes?: string;
  paidAt?: string;
  createdAt?: string;
}

export interface CreatePaymentPayload {
  bookingId: string;
  amount: number;
  paymentType?: 'client_to_contractor' | 'contractor_to_freelancer';
}

/** Deposit funds into escrow for a booking */
export const createPaymentIntent = async (payload: CreatePaymentPayload): Promise<PaymentData> => {
  const { data } = await apiClient.post<{ success: boolean; data: PaymentData }>('/payments/intent', payload);
  return data.data;
};

/** Release escrow funds to payee */
export const releaseEscrow = async (paymentId: string): Promise<PaymentData> => {
  const { data } = await apiClient.post<{ success: boolean; data: PaymentData }>(
    `/payments/${paymentId}/release`
  );
  return data.data;
};

/** Get user payment transaction history */
export const getPaymentHistory = async (): Promise<PaymentData[]> => {
  const { data } = await apiClient.get<{ success: boolean; data: PaymentData[] }>('/payments/history');
  return data.data || [];
};
