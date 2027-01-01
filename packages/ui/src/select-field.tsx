import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectItemIndicator,
	SelectTrigger,
	SelectValue,
} from "@ui-sdk/react/select";
import styles from "./select-field.module.css";

export type SelectFieldProps<T extends string> = {
	label: string;
	/** For a select in a table, where the column and the row already say what it is. */
	hideLabel?: boolean;
	options: ReadonlyArray<{ readonly value: T; readonly label: string }>;
	value: T;
	onValueChange: (value: T) => void;
	disabled?: boolean;
};

export function SelectField<T extends string>({
	label,
	hideLabel = false,
	options,
	value,
	onValueChange,
	disabled = false,
}: SelectFieldProps<T>) {
	return (
		<Field className={styles.field}>
			{!hideLabel && <FieldLabel className={styles.label}>{label}</FieldLabel>}
			<Select<T>
				items={[...options]}
				value={value}
				disabled={disabled}
				onValueChange={(next) => {
					if (next !== null && next !== value) onValueChange(next);
				}}
			>
				<SelectTrigger className={styles.trigger} aria-label={hideLabel ? label : undefined}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value} className={styles.item}>
							{option.label}
							<SelectItemIndicator />
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);
}
