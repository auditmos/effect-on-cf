import type { AccessGroup } from "@repo/contracts/rpc";
import type { Role } from "@repo/domain";
import { SelectField } from "@repo/ui/select-field";

interface FieldProps<T> {
	label: string;
	hideLabel?: boolean;
	value: T;
	onChange: (value: T) => void;
	disabled?: boolean;
}

const ROLE_OPTIONS = [
	{ value: "user", label: "User" },
	{ value: "admin", label: "Administrator" },
] as const satisfies ReadonlyArray<{ value: Role; label: string }>;

export function RoleField({ onChange, ...props }: FieldProps<Role>) {
	return <SelectField {...props} options={ROLE_OPTIONS} onValueChange={onChange} />;
}

const NO_GROUP = "none";

export function GroupField({
	groups,
	value,
	onChange,
	...props
}: FieldProps<number | null> & { groups: readonly AccessGroup[] }) {
	return (
		<SelectField
			{...props}
			options={[
				{ value: NO_GROUP, label: "No access" },
				...groups.map(({ id, name }) => ({ value: String(id), label: name })),
			]}
			value={value === null ? NO_GROUP : String(value)}
			onValueChange={(next) => onChange(next === NO_GROUP ? null : Number(next))}
		/>
	);
}
