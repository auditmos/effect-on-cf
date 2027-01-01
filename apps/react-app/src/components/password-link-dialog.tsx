import type { IssuedLink } from "@repo/contracts/rpc";
import { passwordLinkUrl } from "@repo/domain";
import { Button } from "@repo/ui/button";
import { Dialog } from "@repo/ui/dialog";
import { CopyField } from "./copy-field";

export interface LinkToPassOn extends IssuedLink {
	readonly email: string;
}

interface PasswordLinkDialogProps {
	link: LinkToPassOn | undefined;
	onClose: () => void;
}

/** The one time a link can be read: the database keeps only its hash. */
export function PasswordLinkDialog({ link, onClose }: PasswordLinkDialogProps) {
	return (
		<Dialog
			open={link !== undefined}
			onClose={onClose}
			title={link?.kind === "reset" ? "New password link" : "Invitation link"}
			description={
				link &&
				`Send this link to ${link.email}. It is shown only now, works once and expires ${link.expiresAt.toLocaleString()}.`
			}
			closeOnOutsidePress={false}
		>
			{link && (
				<CopyField
					name="link"
					label="Link"
					value={passwordLinkUrl(window.location.origin, link.token)}
				/>
			)}
			<Button variant="secondary" onClick={onClose}>
				Done
			</Button>
		</Dialog>
	);
}
