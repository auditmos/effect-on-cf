import { Button } from "@repo/ui/button";
import { TextField } from "@repo/ui/text-field";
import { useState } from "react";

interface CopyFieldProps {
	name: string;
	label: string;
	value: string;
}

/** A value shown to be copied, such as a link or a key. */
export function CopyField({ name, label, value }: CopyFieldProps) {
	const [message, setMessage] = useState("");
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setMessage("Copied.");
		} catch {
			setMessage("The browser refused to copy. Select the text and copy it yourself.");
		}
	};
	return (
		<>
			<TextField name={name} label={label} value={value} readOnly />
			<Button onClick={copy}>Copy</Button>
			<p role="status" className="text-sm text-muted-foreground">
				{message}
			</p>
		</>
	);
}
