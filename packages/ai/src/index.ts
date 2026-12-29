export {
	EmailPrompt,
	EmailPromptDefault,
	makeEmailPromptLayer,
} from "./operations/draft-email/prompt.js";
export { draftEmail, MissingEmailFacts } from "./operations/draft-email/run.js";
export {
	type EmailDraft,
	EmailDraftSchema,
	type EmailInput,
	EmailInputSchema,
} from "./operations/draft-email/schema.js";
