# Domain

Schemas and typed errors shared by every app. It depends on `effect` alone.

- `src/schemas/`: branded types and input schemas, one file per domain
- `src/schemas/access.ts`: roles and permissions, the file a new project edits first
- `src/errors/`: `Schema.TaggedError` classes. Give each an `httpApiStatus`, so the API maps it
- Export both from the folder's `index.ts`
