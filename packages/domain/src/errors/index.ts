/**
 * Domain Errors
 *
 * @module
 */

export {
	AccessGroupExistsError,
	AccessGroupInUseError,
	AccessGroupNotFoundError,
	AccountExistsError,
	AccountNotFoundError,
	ApiKeyLimitError,
	ApiKeyNotFoundError,
	Forbidden,
	OwnAccountError,
	PasswordLinkExpiredError,
	Unauthorized,
} from "./auth";
export { DatabaseConnectionError } from "./common";
export { ProjectCreationError, ProjectNotFoundError } from "./project";
