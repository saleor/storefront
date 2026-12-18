/**
 * One internal shape for variant attributes, read from Saleor's typed `assignedAttributes`.
 *
 * Saleor returns one GraphQL type per attribute input type, each with its own `value`.
 * The VariantAssignedAttribute (storefront) and LineAssignedAttribute (checkout) fragments
 * alias those values; {@link toVariantAttribute} folds them back into a `values[]` list so
 * the picker, cart and checkout read a single shape.
 */

export type SaleorAttributeValue = {
	name?: string | null;
	slug?: string | null;
	translation?: string | null;
	hexColor?: string | null;
	file?: { url?: string | null } | null;
};

export type SaleorVariantAttribute = {
	attribute: {
		slug?: string | null;
		name?: string | null;
		inputType?: string | null;
		translation?: { name?: string | null } | null;
	};
	values: SaleorAttributeValue[];
};

/** Structural input: any member of the aliased AssignedAttribute fragments. */
export type AssignedVariantAttribute = {
	attribute: SaleorVariantAttribute["attribute"];
	choice?: SaleorAttributeValue | null;
	choices?: readonly SaleorAttributeValue[];
	swatch?: SaleorAttributeValue | null;
	numeric?: number | null;
	boolean?: boolean | null;
	plainText?: string | null;
	plainTextTranslation?: string | null;
	date?: string | null;
	dateTime?: string | null;
};

export type VariantSelectionScope = {
	assignedVariantAttributes?: ReadonlyArray<{ attribute: { slug: string } }> | null;
};

export type SplitVariantAttributes = {
	selectionAttributes: SaleorVariantAttribute[];
	nonSelectionAttributes: SaleorVariantAttribute[];
};

function assignedValues(assigned: AssignedVariantAttribute): SaleorAttributeValue[] {
	const single = assigned.choice ?? assigned.swatch;
	if (single) return [single];
	if (assigned.choices) return [...assigned.choices];
	if (assigned.numeric != null) return [{ name: String(assigned.numeric) }];
	if (assigned.boolean != null) {
		// Saleor named boolean values "<Attribute>: Yes|No" in the deprecated `values[]`.
		const label = assigned.boolean ? "Yes" : "No";
		return [{ name: `${assigned.attribute.name ?? ""}: ${label}`, slug: String(assigned.boolean) }];
	}
	if (assigned.plainText) return [{ name: assigned.plainText, translation: assigned.plainTextTranslation }];
	const date = assigned.date ?? assigned.dateTime;
	return date ? [{ name: date }] : [];
}

export function toVariantAttribute(assigned: AssignedVariantAttribute): SaleorVariantAttribute {
	return { attribute: assigned.attribute, values: assignedValues(assigned) };
}

/**
 * Split a variant's attributes into selection (color, size) and the rest, keeping Saleor's
 * product-type assignment order. The scope comes from
 * `ProductType.assignedVariantAttributes(variantSelection: VARIANT_SELECTION)`.
 */
export function splitVariantAttributes(
	assigned: readonly AssignedVariantAttribute[],
	scope: VariantSelectionScope | null | undefined,
): SplitVariantAttributes {
	const selectionSlugs = new Set(scope?.assignedVariantAttributes?.map((a) => a.attribute.slug));
	const split: SplitVariantAttributes = { selectionAttributes: [], nonSelectionAttributes: [] };
	for (const item of assigned) {
		const target = selectionSlugs.has(item.attribute.slug ?? "")
			? split.selectionAttributes
			: split.nonSelectionAttributes;
		target.push(toVariantAttribute(item));
	}
	return split;
}

/** Localized label for an attribute value (e.g. black → czarny). */
export function getAttributeValueDisplayName(value: SaleorAttributeValue): string {
	const fallback = value.name?.trim() ?? "";
	if (!fallback) return "";
	return value.translation?.trim() ? value.translation : fallback;
}
