import { createDraft } from './create-draft.js';
import { findCustomer } from './find-customer.js';
import { findDealer } from './find-dealer.js';
import { findOwner } from './find-owner.js';
import { findPlot } from './find-plot.js';
import { getDues } from './get-dues.js';
import { getPayments } from './get-payments.js';
import type { AgentTool } from './tool.js';

/** Every tool the agent loop and the MCP server expose. Add new tools here only. */
export const TOOLS: readonly AgentTool[] = [
  findPlot, findOwner, findDealer, findCustomer, getDues, getPayments, createDraft,
];
