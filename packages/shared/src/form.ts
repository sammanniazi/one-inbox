import { z } from 'zod';
import type { Department } from './enums.js';
import { RECORD_SCHEMAS, REQUIRED_FIELDS } from './records.js';

export type FieldKind = 'text' | 'longtext' | 'number' | 'date' | 'enum';
export interface FieldMeta {
  readonly key: string;
  readonly kind: FieldKind;
  readonly options: readonly string[];
  readonly required: boolean;
}

const LONG_TEXT = new Set(['complaint', 'details', 'remaining_plan']);

/** Form fields of a department, read from the same Zod schema the API validates with. */
export function fieldsOf(department: Department): FieldMeta[] {
  const json = z.toJSONSchema(RECORD_SCHEMAS[department], { io: 'input' }) as {
    properties: Record<string, { anyOf?: Record<string, unknown>[] } & Record<string, unknown>>;
  };
  const required = new Set<string>(REQUIRED_FIELDS[department] as readonly string[]);
  return Object.entries(json.properties).map(([key, prop]) => {
    const variant = (prop.anyOf?.find((v) => v.type !== 'null') ?? prop) as { type?: string; enum?: string[]; format?: string };
    return { key, kind: kindOf(key, variant), options: variant.enum ?? [], required: required.has(key) };
  });
}

function kindOf(key: string, { type, enum: options, format }: { type?: string; enum?: string[]; format?: string }): FieldKind {
  if (options) return 'enum';
  if (type === 'number' || type === 'integer') return 'number';
  if (format === 'date') return 'date';
  return LONG_TEXT.has(key) ? 'longtext' : 'text';
}

/** A form string back to its typed value (null for empty). A bad number stays a string, so the schema rejects it. */
export function toValue(meta: FieldMeta, raw: string): unknown {
  const value = raw.trim();
  if (value === '') return null;
  if (meta.kind !== 'number') return value;
  const number = Number(value.replaceAll(',', ''));
  return Number.isFinite(number) ? number : value;
}

export const toInput = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
