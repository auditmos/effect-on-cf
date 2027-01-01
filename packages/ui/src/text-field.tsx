import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import styles from "./text-field.module.css";

export type TextFieldProps = {
	name: string;
	label: string;
	type?: "text" | "email" | "password";
	description?: string;
	/** A message from the app or the server. Without one, the browser's own checks show theirs. */
	error?: string;
	autoComplete?: string;
	required?: boolean;
	minLength?: number;
	maxLength?: number;
	readOnly?: boolean;
	value: string;
	onValueChange?: (value: string) => void;
};

export function TextField({
	label,
	name,
	type = "text",
	description,
	error,
	...input
}: TextFieldProps) {
	return (
		<Field name={name} {...(error ? { invalid: true } : {})} className={styles.field}>
			<FieldLabel className={styles.label}>{label}</FieldLabel>
			<Input {...input} type={type} className={styles.input} />
			{description && (
				<FieldDescription className={styles.description}>{description}</FieldDescription>
			)}
			{error ? (
				<FieldError match className={styles.error}>
					{error}
				</FieldError>
			) : (
				<FieldError className={styles.error} />
			)}
		</Field>
	);
}
