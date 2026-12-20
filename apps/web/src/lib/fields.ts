import { RECORD_SCHEMAS, REQUIRED_FIELDS, type Department } from "@one-inbox/shared";
import { z } from "zod";

export type FieldKind = "text" | "longtext" | "number" | "date" | "enum";
export interface FieldMeta {
  key: string;
  kind: FieldKind;
  options: string[];
  required: boolean;
}

const LONG = new Set(["complaint", "details", "remaining_plan"]);

/** Builds the edit form from the same Zod schema the API validates with. */
export function fieldsOf(department: Department): FieldMeta[] {
  const json = z.toJSONSchema(RECORD_SCHEMAS[department], { io: "input" }) as { properties: Record<string, { anyOf?: Record<string, unknown>[] } & Record<string, unknown>> };
  const required = new Set<string>(REQUIRED_FIELDS[department] as readonly string[]);
  return Object.entries(json.properties).map(([key, prop]) => {
    const variant = (prop.anyOf?.find((v) => v.type !== "null") ?? prop) as { type?: string; enum?: string[]; format?: string };
    const kind: FieldKind = variant.enum ? "enum" : variant.type === "number" || variant.type === "integer" ? "number" : variant.format === "date" ? "date" : LONG.has(key) ? "longtext" : "text";
    return { key, kind, options: variant.enum ?? [], required: required.has(key) };
  });
}

/** Form strings back to typed values (null for empty). */
export function toValue(meta: FieldMeta, raw: string): unknown {
  const value = raw.trim();
  if (value === "") return null;
  if (meta.kind === "number") {
    const n = Number(value.replaceAll(",", ""));
    return Number.isFinite(n) ? n : value;
  }
  return value;
}

export const toInput = (value: unknown) => (value === null || value === undefined ? "" : String(value));
