import { z } from "zod";

const shortLine = z.string().trim().min(1).max(240);
const optionalParagraph = z.string().trim().max(2_000).nullable().default(null);

export const projectTaskStateSchema = z.enum([
  "not_started",
  "started",
  "in_progress",
  "awaiting_verification",
  "verified_complete",
]);

export const buildUpdateCategorySchema = z.enum([
  "progress",
  "milestone",
  "blocker",
  "scope_change",
  "handoff",
]);

const clientUpdateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1).max(4_000),
  completed: z.array(shortLine).max(6).default([]),
  impact: optionalParagraph,
  changesFromPlan: optionalParagraph,
  nextSteps: z.array(shortLine).max(4).default([]),
  clientActionRequired: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1).max(40)).max(4).default([]),
}).strict();

const proposedTaskStateSchema = z.object({
  taskId: z.string().uuid(),
  state: projectTaskStateSchema,
}).strict();

const internalUpdateSchema = z.object({
  notes: z.string().trim().max(20_000).default(""),
  blockers: z.array(shortLine).max(20).default([]),
}).strict();

const proposedUpdateSchema = z.object({
  taskStates: z.array(proposedTaskStateSchema).max(100).default([]),
  progressPercent: z.number().int().min(0).max(100).nullable().default(null),
  stage: z.enum([
    "lead",
    "intro_call_scheduled",
    "initial_summary_preparation",
    "discovery_offer_awaiting_client",
    "discovery_payment_pending",
    "full_discovery_and_planning",
    "solution_options_preparation",
    "proposal_and_contract_awaiting_client",
    "initial_payment_pending",
    "delivery",
    "client_review",
    "rollout",
    "support",
    "completed",
    "cancelled",
  ]).nullable().default(null),
}).strict();

const contextSchema = z.object({
  sessionSummary: z.string().trim().min(1).max(8_000),
  completedTaskIds: z.array(z.string().uuid()).max(100).default([]),
  partialTasks: z.array(shortLine).max(30).default([]),
  decisions: z.array(shortLine).max(30).default([]),
  blockers: z.array(shortLine).max(30).default([]),
  discoveredWork: z.array(shortLine).max(30).default([]),
  nextSessionGoal: z.string().trim().max(2_000).default(""),
}).strict();

export const buildUpdateImportSchema = z.object({
  schemaVersion: z.literal("1"),
  projectId: z.string().uuid(),
  sessionId: z.string().trim().min(1).max(160),
  category: buildUpdateCategorySchema,
  client: clientUpdateSchema,
  internal: internalUpdateSchema,
  proposed: proposedUpdateSchema,
  context: contextSchema,
  visibility: z.enum(["client", "internal"]),
}).strict();

export const buildUpdateContentSchema = clientUpdateSchema.extend({
  schemaVersion: z.literal("1"),
}).strict();

export const privateUpdateContentSchema = z.object({
  internalNotes: z.string().trim().max(20_000).default(""),
  proposedTaskStates: z.array(proposedTaskStateSchema).max(100).default([]),
  proposedProgressPercent: z.number().int().min(0).max(100).nullable().default(null),
  proposedStage: proposedUpdateSchema.shape.stage,
}).strict();

export const buildUpdateDraftMutationSchema = z.object({
  projectId: z.string().uuid(),
  updateId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  contentPayload: z.string().min(2).max(50_000),
  privatePayload: z.string().min(2).max(50_000),
  category: buildUpdateCategorySchema,
  clientActionRequired: z.enum(["true", "false"]),
});

/*
 * The delivery plan the owner authors. Weights are relative shares, not percentages —
 * milestone weights roll up across the project, task weights only inside their milestone
 * — so they are bounded but never required to sum to anything in particular.
 */
const planWeight = z.number().positive().max(100_000);

export const deliveryPlanTaskSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  weight: planWeight,
  clientVisible: z.boolean().default(true),
}).strict();

export const deliveryPlanMilestoneSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(160),
  weight: planWeight,
  clientVisible: z.boolean().default(true),
  tasks: z.array(deliveryPlanTaskSchema).max(40).default([]),
}).strict();

export const deliveryPlanSchema = z
  .array(deliveryPlanMilestoneSchema)
  .max(40)
  .superRefine((milestones, ctx) => {
    if (milestones.reduce((total, milestone) => total + milestone.tasks.length, 0) > 200) {
      ctx.addIssue({ code: "custom", message: "התוכנית גדולה מדי" });
    }
    // A milestone with no tasks contributes a hard zero to progress forever, which reads
    // as a stalled project rather than an unplanned one.
    milestones.forEach((milestone, index) => {
      if (milestone.tasks.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: [index, "tasks"],
          message: "לכל אבן דרך צריכה להיות לפחות משימה אחת",
        });
      }
    });
  });

export const deliveryPlanMutationSchema = z.object({
  projectId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  planPayload: z.string().min(2).max(60_000),
});

export type DeliveryPlanInput = z.infer<typeof deliveryPlanSchema>;
export type DeliveryPlanMilestoneInput = z.infer<typeof deliveryPlanMilestoneSchema>;
export type BuildUpdateImport = z.infer<typeof buildUpdateImportSchema>;
export type BuildUpdateContent = z.infer<typeof buildUpdateContentSchema>;
export type PrivateUpdateContent = z.infer<typeof privateUpdateContentSchema>;
export type ProjectTaskState = z.infer<typeof projectTaskStateSchema>;

export function clientContentFromImport(input: BuildUpdateImport): BuildUpdateContent {
  return { schemaVersion: "1", ...input.client };
}

export function privateContentFromImport(input: BuildUpdateImport): PrivateUpdateContent {
  return {
    internalNotes: [input.internal.notes, ...input.internal.blockers].filter(Boolean).join("\n"),
    proposedTaskStates: input.proposed.taskStates,
    proposedProgressPercent: input.proposed.progressPercent,
    proposedStage: input.proposed.stage,
  };
}
