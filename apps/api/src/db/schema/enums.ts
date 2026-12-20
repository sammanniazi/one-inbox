import {
  CUSTOMER_KINDS,
  DEPARTMENTS,
  MESSAGE_CHANNELS,
  PLOT_STATUSES,
  PROCESSING_STATUSES,
  PAYMENT_KINDS,
  PAYMENT_METHODS,
  RECORD_STATUSES,
  STAFF_ROLES,
} from '@one-inbox/shared';
import { pgEnum } from 'drizzle-orm/pg-core';

export const department = pgEnum('department', DEPARTMENTS);
export const messageChannel = pgEnum('message_channel', MESSAGE_CHANNELS);
export const recordStatus = pgEnum('record_status', RECORD_STATUSES);
export const staffRole = pgEnum('staff_role', STAFF_ROLES);
export const paymentMethod = pgEnum('payment_method', PAYMENT_METHODS);
export const plotStatus = pgEnum('plot_status', PLOT_STATUSES);
export const processingStatus = pgEnum('processing_status', PROCESSING_STATUSES);
export const customerKind = pgEnum('customer_kind', CUSTOMER_KINDS);
export const paymentKind = pgEnum('payment_kind', PAYMENT_KINDS);
