"use client";

import { useDefaultRenderTool, useRenderTool } from "@copilotkit/react-core/v2";
import { z } from "zod";
import { DecisionCard, EditCard, LookupLine } from "./action-cards";
import { IntakeCard } from "./intake-card";

const AnyInput = z.record(z.string(), z.unknown());

/** Draws the copilot's tool calls as interface instead of text. */
export function useToolViews() {
  useRenderTool({ name: "file_message", parameters: AnyInput, render: ({ result, status }) => <IntakeCard result={result} done={status === "complete"} /> }, []);
  useRenderTool({ name: "edit_record", parameters: AnyInput, render: ({ result }) => <EditCard result={result} /> }, []);
  useRenderTool({ name: "propose_decision", parameters: AnyInput, render: ({ result }) => <DecisionCard result={result} /> }, []);
  useDefaultRenderTool({ render: ({ name, parameters, result, status }) => <LookupLine name={name} input={parameters ?? {}} result={result} done={status === "complete"} /> }, []);
}
