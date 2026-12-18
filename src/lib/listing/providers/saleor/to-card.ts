import "server-only";

import type { ProductListItemFragment } from "@/gql/graphql";
import { getColorHex, isColorAttribute, isSizeAttribute } from "@/lib/colors";
import { sortByOptionLabel } from "@/lib/sizes";
import { localeConfig, resolveLocaleFromSlug } from "@/config/locale";
import { PDP_VARIANT_CAP } from "@/config/variants";
import { normalizeFacetValueSlug } from "@/config/facets";
import { calculateDiscountPercent, hasDiscount, hasDiscountInPriceRange } from "@/lib/pricing";
import { buildStorefrontPath } from "@/lib/storefront-path";
import { pickTranslatedName, pickTranslatedSlug } from "@/lib/saleor-translations";
import { isBestseller } from "@/lib/catalog/product-flags";
import { buildSaleorSrcSet } from "@/lib/images";
import type { ProductCardView } from "@/lib/storefront/contract/listing";
import { splitVariantAttributes, type SaleorVariantAttribute } from "@/lib/variant-attributes";

type SampleVariant = NonNullable<ProductListItemFragment["productVariants"]>["edges"][number]["node"];

/** The per-slug facet lookups in ProductListItem.graphql, one per PLP_FACETS attribute slug. */
export const PLP_FACET_ATTRIBUTE_FIELDS = ["color", "colour", "size", "shoeSize", "clothingSize"] as const;

/** Selection attributes (color, size) of the capped variant sample. */
function sampleSelectionAttributes(product: ProductListItemFragment): SaleorVariantAttribute[] {
	return (product.productVariants?.edges ?? []).flatMap(({ node }: { node: SampleVariant }) => {
		const assigned = PLP_FACET_ATTRIBUTE_FIELDS.flatMap((field) => node[field] ?? []);
		return splitVariantAttributes(assigned, product.productType).selectionAttributes;
	});
}

function attributeValueSlug(value: { name?: string | null; slug?: string | null }): string {
	const slug = value.slug?.trim();
	if (slug) return normalizeFacetValueSlug(slug);
	const name = value.name?.trim();
	return name ? normalizeFacetValueSlug(name) : "";
}

function extractColors(attributes: SaleorVariantAttribute[]): { name: string; slug: string; hex: string }[] {
	const colorSet = new Map<string, { name: string; hex: string }>();
	attributes.forEach((attr) => {
		if (!isColorAttribute(attr.attribute.slug ?? "")) return;
		attr.values.forEach((value) => {
			const slug = attributeValueSlug(value);
			const colorName = value.name;
			if (!slug || !colorName || colorSet.has(slug)) return;
			colorSet.set(slug, { name: colorName, hex: getColorHex(value) ?? "#6b7280" });
		});
	});
	return Array.from(colorSet.entries()).map(([slug, { name, hex }]) => ({ name, slug, hex }));
}

function extractSizes(attributes: SaleorVariantAttribute[]): { name: string; slug: string }[] {
	const sizeSet = new Map<string, string>();
	attributes.forEach((attr) => {
		if (!isSizeAttribute(attr.attribute.slug ?? "")) return;
		attr.values.forEach((value) => {
			const slug = attributeValueSlug(value);
			const name = value.name;
			if (!slug || !name || sizeSet.has(slug)) return;
			sizeSet.set(slug, name);
		});
	});
	return sortByOptionLabel(Array.from(sizeSet.entries()).map(([slug, name]) => ({ name, slug })));
}

/** Map a Saleor list item to the listing card view. */
export function toProductCardData(
	product: ProductListItemFragment,
	locale: string,
	channel: string,
): ProductCardView {
	const startPrice = product.pricing?.priceRange?.start?.gross;
	const stopPrice = product.pricing?.priceRange?.stop?.gross;
	const undiscountedStartPrice = product.pricing?.priceRangeUndiscounted?.start?.gross;
	const startAmount = startPrice?.amount ?? 0;
	const stopAmount = stopPrice?.amount;
	const isSale = hasDiscountInPriceRange(
		product.pricing?.priceRange,
		product.pricing?.priceRangeUndiscounted,
	);
	const undiscountedStartAmount = undiscountedStartPrice?.amount;
	const discountPercent =
		isSale && hasDiscount(startAmount, undiscountedStartAmount)
			? calculateDiscountPercent(startAmount, undiscountedStartAmount)
			: null;
	const variantSampleSize = product.productVariants?.edges.length ?? 0;
	const selectionAttributes = sampleSelectionAttributes(product);
	const variantTotalCount = product.productVariants?.totalCount ?? variantSampleSize;
	const productName = pickTranslatedName(product);
	const categoryName = product.category ? pickTranslatedName(product.category) : null;

	return {
		id: product.id,
		name: productName,
		slug: product.slug,
		brand: categoryName,
		price: startAmount,
		priceStop: stopAmount != null && stopAmount !== startAmount ? stopAmount : null,
		compareAtPrice: isSale ? undiscountedStartAmount : null,
		discountPercent,
		currency: startPrice?.currency ?? localeConfig.fallbackCurrency,
		image: product.thumbnail?.url ?? "/placeholder.svg",
		imageSrcSet: buildSaleorSrcSet([
			{ width: 256, url: product.thumbnail256?.url },
			{ width: 512, url: product.thumbnail512?.url },
			{ width: 1024, url: product.thumbnail?.url },
		]),
		imageAlt: product.thumbnail?.alt ?? productName,
		hoverImage: null,
		localeBcp47: resolveLocaleFromSlug(locale).bcp47,
		href: buildStorefrontPath(locale, channel, `/products/${pickTranslatedSlug(product)}`),
		badge: isSale ? "Sale" : null,
		isBestseller: isBestseller(product),
		colors: extractColors(selectionAttributes),
		sizes: extractSizes(selectionAttributes),
		category: product.category
			? {
					id: product.category.id,
					name: categoryName ?? product.category.name,
					slug: product.category.slug,
				}
			: null,
		createdAt: product.created,
		hasVariants: variantTotalCount > 1,
		variantTotalCount,
		variantSampleSize,
		isOverVariantCap: variantTotalCount > PDP_VARIANT_CAP,
	};
}
