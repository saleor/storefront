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
	richText?: unknown;
	richTextTranslation?: unknown;
	fileValue?: { url?: string | null } | null;
	ref?: { name?: string | null } | null;
	refs?: ReadonlyArray<{ name?: string | null }>;
};

/** Plain text of an EditorJS rich-text value (Saleor's AssignedTextAttribute JSON). */
function richTextToPlain(value: unknown): string | null {
	const blocks = (value as { blocks?: Array<{ data?: { text?: unknown } } | null> } | null)?.blocks;
	if (!Array.isArray(blocks)) return null;
	const text = blocks
		.map((block) =>
			typeof block?.data?.text === "string" ? block.data.text.replace(/<[^>]*>/g, "").trim() : "",
		)
		.filter(Boolean)
		.join(" ");
	return text || null;
}

function fileName(url: string): string {
	const path = url.split(/[?#]/)[0] ?? "";
	return decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
}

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
	const richText = richTextToPlain(assigned.richText);
	if (richText) return [{ name: richText, translation: richTextToPlain(assigned.richTextTranslation) }];
	if (assigned.fileValue?.url) {
		return [{ name: fileName(assigned.fileValue.url), file: { url: assigned.fileValue.url } }];
	}
	if (assigned.ref) return [{ name: assigned.ref.name }];
	if (assigned.refs) return assigned.refs.map((ref) => ({ name: ref.name }));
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
