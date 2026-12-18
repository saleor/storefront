/**
 * Shared Saleor variant shapes + attribute value ID helpers for PDP selection.
 */

import { pickTranslatedName } from "@/lib/saleor-translations";
import {
	getAttributeValueDisplayName,
	type SaleorAttributeValue,
	type SaleorVariantAttribute,
} from "@/lib/variant-attributes";

export { getAttributeValueDisplayName, type SaleorAttributeValue, type SaleorVariantAttribute };

export type SaleorVariant = {
	id: string;
	name: string;
	quantityAvailable?: number | null;
	selectionAttributes: SaleorVariantAttribute[];
	nonSelectionAttributes?: SaleorVariantAttribute[];
	pricing?: {
		price?: { gross: { amount: number; currency: string } } | null;
		priceUndiscounted?: { gross: { amount: number; currency: string } } | null;
	} | null;
};

/** Normalize attribute value names to URL-safe option IDs. */
export function normalizeAttributeValueId(name: string): string {
	return name.toLowerCase().replace(/\s+/g, "-");
}

/**
 * Stable, readable selection id for URL params.
 *
 * Prefers Saleor's `slug` (e.g. "pure-blue") so URLs stay human-readable and
 * translation-independent.
 */
export function getAttributeValueSelectionId(value: SaleorAttributeValue): string {
	const slug = value.slug?.trim();
	if (slug) return normalizeAttributeValueId(slug);
	const name = value.name?.trim();
	return name ? normalizeAttributeValueId(name) : "";
}

export function getAttributeDisplayName(attribute: SaleorVariantAttribute["attribute"]): string {
	const fallback = attribute.name?.trim() ?? attribute.slug ?? "";
	return pickTranslatedName({ name: fallback, translation: attribute.translation });
}
