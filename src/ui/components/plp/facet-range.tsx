"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A side kept within the bounds; dates compare as `YYYY-MM-DD` text. */
function clamp(value: string, bounds: { min: string; max: string }, date: boolean): string {
	if (!value) return value;
	if (date) return value < bounds.min ? bounds.min : value > bounds.max ? bounds.max : value;
	const number = Number(value);
	if (!Number.isFinite(number)) return "";
	return String(Math.min(Math.max(number, Number(bounds.min)), Number(bounds.max)));
}

/**
 * Min and max inputs for a `range` facet. The selection is one value, `<min>..<max>`, either side
 * optional; both empty clears it. Remount with `key={value}` so a URL change resets the inputs.
 */
export function FacetRange({
	label,
	bounds,
	value,
	onChange,
}: {
	label: string;
	bounds: { min: string; max: string };
	value?: string;
	onChange: (value: string | null) => void;
}) {
	const t = useTranslations("plp.filterLabels");
	const [initialMin = "", initialMax = ""] = value?.includes("..") ? value.split("..") : [];
	const [min, setMin] = useState(initialMin);
	const [max, setMax] = useState(initialMax);
	const type = DATE.test(bounds.min) ? "date" : "number";
	const input = (side: "min" | "max", current: string, set: (value: string) => void) => (
		<label className="block min-w-0 text-xs text-muted-foreground">
			{t(side)}
			<Input
				type={type}
				step={type === "number" ? "any" : undefined}
				min={bounds.min}
				max={bounds.max}
				placeholder={bounds[side]}
				value={current}
				aria-label={`${label}: ${t(side)}`}
				onChange={(event) => set(event.target.value)}
				// Inside a dropdown menu, typeahead would take the keys
				onKeyDown={(event) => event.stopPropagation()}
				className="mt-1 h-9 px-2 text-sm text-foreground"
			/>
		</label>
	);
	return (
		<form
			className="space-y-2"
			onSubmit={(event) => {
				event.preventDefault();
				const date = type === "date";
				const [from, to] = [clamp(min, bounds, date), clamp(max, bounds, date)];
				onChange(from || to ? `${from}..${to}` : null);
			}}
		>
			<div className="grid grid-cols-2 gap-2">
				{input("min", min, setMin)}
				{input("max", max, setMax)}
			</div>
			<Button type="submit" variant="outline-solid" size="sm" className="w-full bg-transparent">
				{t("apply")}
			</Button>
		</form>
	);
}
