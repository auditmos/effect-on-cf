import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import styles from "./checkbox-field.module.css";

export type CheckboxFieldProps = {
	label: string;
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
};

export function CheckboxField({ label, checked, onCheckedChange }: CheckboxFieldProps) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: Checkbox renders the control this label names
		<label className={styles.label}>
			<Checkbox
				className={styles.checkbox}
				checked={checked}
				onCheckedChange={(next) => onCheckedChange(next === true)}
			>
				<CheckboxIndicator />
			</Checkbox>
			{label}
		</label>
	);
}
