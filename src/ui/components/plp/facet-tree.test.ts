import { describe, expect, it } from "vitest";
import type { FacetValueView } from "@/lib/storefront/contract/listing";
import { treeTrail } from "./facet-tree";

const node = (value: string, selected = false): FacetValueView => {
	const parts = value.split(" > ");
	return {
		value,
		label: parts.at(-1) ?? value,
		selected,
		field: `categories.lvl${parts.length - 1}`,
		parent: parts.slice(0, -1).join(" > ") || undefined,
	};
};

const values = [
	node("Apparel"),
	node("Books"),
	node("Apparel > Shirts"),
	node("Apparel > Sneakers"),
	node("Apparel > Shirts > T-shirts"),
	node("Apparel > Shirts > T-shirts > V-neck"),
	node("Apparel > Shirts > Polo shirts"),
];
const labels = (list: FacetValueView[]) => list.map((value) => value.label);

describe("treeTrail", () => {
	it("shows only the roots when nothing is selected", () => {
		const trail = treeTrail(values, () => false);
		expect(labels(trail.chain)).toEqual([]);
		expect(labels(trail.children)).toEqual(["Apparel", "Books"]);
	});

	it("shows the deepest selection's ancestors and children, never its siblings", () => {
		const selected = new Set(["Apparel", "Apparel > Shirts > T-shirts"]);
		const trail = treeTrail(values, (value) => selected.has(value.value));
		expect(labels(trail.chain)).toEqual(["Apparel", "Shirts", "T-shirts"]);
		expect(labels(trail.children)).toEqual(["V-neck"]);
	});
});
