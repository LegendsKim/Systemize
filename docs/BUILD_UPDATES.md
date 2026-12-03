# Build updates

Build updates are project-scoped, versioned records used during the `delivery`,
`client_review`, `rollout`, and `support` stages.

## Migration order

1. `00020_delivery_plan_progress.sql` creates weighted milestones/tasks and makes
   `projects.progress_percent` a derived cache.
2. `00021_project_build_updates.sql` creates imports, context snapshots, drafts,
   private proposals, immutable publications, and the private Storage bucket.

The second migration depends on the first and must never be applied alone.

## Import contract

The owner copies the prompt from the build tab and imports JSON with
`schemaVersion: "1"`. The payload contains these isolated sections:

- `client`: the only copy that can reach a client-facing update row.
- `internal`: owner-only notes and blockers.
- `proposed`: task-state, progress, and stage suggestions. Suggestions never
  mutate project state during import.
- `context`: the bounded snapshot supplied to the next work session.

Invalid, oversized, mismatched, and duplicate imports are recorded with stable
rejection codes. Accepted fingerprints are unique per project, and sequence
allocation is serialized with a project advisory lock.

## Progress and publication

Progress is calculated from owner-accepted task states and milestone/task
weights. Direct writes to `projects.progress_percent` are rejected. Importing or
editing an update cannot alter progress; accepting proposed task states is a
separate idempotent action.

Publication snapshots the current derived progress, records a project event,
and creates client notifications. Published update rows, private companions,
image metadata, and Storage objects cannot be changed or removed.

Images are private, limited to 8 MB, validated by file signature, require alt
text, and use content-addressed paths:

`{projectId}/{updateId}/{before|after}-{sha256}.{jpg|png|webp}`

## Verification

Run:

```sh
npm run check
npm run build
npm run test:e2e:portal
npx supabase test db
```
