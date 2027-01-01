import {
	DialogBackdrop,
	DialogContent,
	DialogDescription,
	DialogTitle,
	Dialog as SdkDialog,
} from "@ui-sdk/react/dialog";
import type { ReactNode } from "react";
import styles from "./dialog.module.css";

export type DialogProps = {
	open: boolean;
	onClose: () => void;
	title: string;
	description?: string;
	/** Pass `false` when a stray click would lose something, such as a typed form. */
	closeOnOutsidePress?: boolean;
	children: ReactNode;
};

export function Dialog({
	open,
	onClose,
	title,
	description,
	closeOnOutsidePress = true,
	children,
}: DialogProps) {
	return (
		<SdkDialog
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
			closeOnOutsidePress={closeOnOutsidePress}
		>
			<DialogBackdrop />
			<DialogContent>
				<DialogTitle className={styles.title}>{title}</DialogTitle>
				{description && (
					<DialogDescription className={styles.description}>{description}</DialogDescription>
				)}
				{children}
			</DialogContent>
		</SdkDialog>
	);
}
