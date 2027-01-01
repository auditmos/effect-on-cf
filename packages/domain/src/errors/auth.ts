/**
 * Sign-in, access and account errors
 *
 * @module
 */
import { Schema as S } from "effect";

/** No valid session or API key. The panel sends the person to the login screen. */
export class Unauthorized extends S.TaggedError<Unauthorized>()(
	"Unauthorized",
	{},
	{ httpApiStatus: 401 },
) {}

/** A valid session or API key without the role or permission this call needs. */
export class Forbidden extends S.TaggedError<Forbidden>()(
	"Forbidden",
	{},
	{ httpApiStatus: 403 },
) {}

export class AccountExistsError extends S.TaggedError<AccountExistsError>()(
	"AccountExistsError",
	{ email: S.String },
	{ httpApiStatus: 409 },
) {}

export class AccountNotFoundError extends S.TaggedError<AccountNotFoundError>()(
	"AccountNotFoundError",
	{ account: S.String },
	{ httpApiStatus: 404 },
) {}

/** An account with a password or an API key, revoked ones too, is blocked and never deleted. */
export class AccountInUseError extends S.TaggedError<AccountInUseError>()(
	"AccountInUseError",
	{ account: S.String },
	{ httpApiStatus: 409 },
) {}

/** Nobody blocks, demotes or resets the account they act as, so an admin always remains. */
export class OwnAccountError extends S.TaggedError<OwnAccountError>()(
	"OwnAccountError",
	{},
	{ httpApiStatus: 409 },
) {}

/** An expired, used, replaced or unknown link: the answer never says which. */
export class PasswordLinkExpiredError extends S.TaggedError<PasswordLinkExpiredError>()(
	"PasswordLinkExpiredError",
	{},
	{ httpApiStatus: 410 },
) {}

export class AccessGroupExistsError extends S.TaggedError<AccessGroupExistsError>()(
	"AccessGroupExistsError",
	{ name: S.String },
	{ httpApiStatus: 409 },
) {}

export class AccessGroupNotFoundError extends S.TaggedError<AccessGroupNotFoundError>()(
	"AccessGroupNotFoundError",
	{ id: S.Number },
	{ httpApiStatus: 404 },
) {}

/** A group that still has accounts is not deleted: move them first. */
export class AccessGroupInUseError extends S.TaggedError<AccessGroupInUseError>()(
	"AccessGroupInUseError",
	{ id: S.Number },
	{ httpApiStatus: 409 },
) {}

/** The account has as many working keys as it may: revoke one first. */
export class ApiKeyLimitError extends S.TaggedError<ApiKeyLimitError>()(
	"ApiKeyLimitError",
	{ limit: S.Number },
	{ httpApiStatus: 409 },
) {}

export class ApiKeyNotFoundError extends S.TaggedError<ApiKeyNotFoundError>()(
	"ApiKeyNotFoundError",
	{ id: S.String },
	{ httpApiStatus: 404 },
) {}
