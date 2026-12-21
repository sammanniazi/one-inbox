import { z } from 'zod';

/** The six departments from the brief. Single source of truth for web + api + evals. */
export const DEPARTMENTS = [
  'SALES',
  'FINANCE',
  'RECOVERY',
  'CUSTOMER_SERVICE',
  'MARKETING_LEADS',
  'FILE_TRANSFER_POSSESSION',
] as const;

export const Department = z.enum(DEPARTMENTS);
export type Department = z.infer<typeof Department>;

export const MESSAGE_CHANNELS = ['TEXT', 'VOICE', 'IMAGE', 'SMS', 'EMAIL'] as const;
export const MessageChannel = z.enum(MESSAGE_CHANNELS);
export type MessageChannel = z.infer<typeof MessageChannel>;

/** Lifecycle of a draft record. Nothing is "saved" until a staff member moves it to APPROVED. */
export const RECORD_STATUSES = ['NEEDS_INFO', 'PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const;
export const RecordStatus = z.enum(RECORD_STATUSES);
export type RecordStatus = z.infer<typeof RecordStatus>;

/** Where the agent is with an inbound message. */
export const PROCESSING_STATUSES = ['QUEUED', 'PROCESSING', 'DRAFTED', 'NO_ACTION', 'FAILED'] as const;
export const ProcessingStatus = z.enum(PROCESSING_STATUSES);
export type ProcessingStatus = z.infer<typeof ProcessingStatus>;

/** Raised on the message itself by server-side checks, independent of the model. */
export const MESSAGE_FLAGS = ['possible_injection', 'possible_duplicate'] as const;
export type MessageFlag = (typeof MESSAGE_FLAGS)[number];

export const STAFF_ROLES = ['STAFF', 'ADMIN'] as const;
export const StaffRole = z.enum(STAFF_ROLES);
export type StaffRole = z.infer<typeof StaffRole>;

export const DEPARTMENT_NAMES: Record<Department, string> = {
  SALES: 'Sales',
  FINANCE: 'Finance',
  RECOVERY: 'Recovery',
  CUSTOMER_SERVICE: 'Customer Service',
  MARKETING_LEADS: 'Marketing & Leads',
  FILE_TRANSFER_POSSESSION: 'File Transfer',
};
