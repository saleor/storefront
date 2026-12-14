/**
 * PLP attribute facet configuration.
 *
 * Colors/sizes are presets of this table — not hardcoded special cases in the
 * GraphQL layer. Forks override this file to change which attribute slugs are
 * facets, URL param names, or alias lists.
 *
 * Listing queries use `buildProductListingConstraints` in the Saleor listing provider: when
 * facets are selected, Saleor `ProductWhereInput` ORs every slug in
 * `attributeSlug` + `attributeAliases` (e.g. `size` | `shoe-size`). URL tokens
 * are value slugs (normalized), not display names.
 *
 * @see skills/saleor-paper-storefront/rules/product-filtering.md
 */

export type PlpFacetControl = "swatch" | "chip";

export type PlpFacetConfig = {
	/** URL search-param key (e.g. `colors`, `sizes`). Same as `id`. */
	param: string;
	/** Facet id on `ListingQuery.selections`. */
	id: string;
	/** next-intl key under the listing namespace. Falls back to `param`. */
	labelKey: string;
	/**
	 * Primary Saleor attribute slug (first OR branch in listing `where`).
	 * Always include real catalog slugs in `attributeAliases` too — e.g. sneakers
	 * often use `shoe-size` while apparel uses `size`.
	 */
	attributeSlug: string;
	/**
	 * Additional attribute slugs OR'd with `attributeSlug` in listing filters,
	 * and recognized when extracting options from card samples.
	 */
	attributeAliases: readonly string[];
	control: PlpFacetControl;
	/** Per-provider field mapping. A provider ignores sources it does not own. */
	source: {
		saleor: { attributes: readonly string[] };
		fixture: { field: string };
	};
};

export const PLP_FACETS: readonly PlpFacetConfig[] = [
	{
		param: "colors",
		id: "colors",
		labelKey: "colors",
		attributeSlug: "color",
		attributeAliases: ["colour"],
		control: "swatch",
		source: {
			saleor: { attributes: ["color", "colour"] },
			fixture: { field: "color" },
		},
	},
	{
		param: "sizes",
		id: "sizes",
		labelKey: "sizes",
		attributeSlug: "size",
		attributeAliases: ["shoe-size", "clothing-size"],
		control: "chip",
		source: {
			saleor: { attributes: ["size", "shoe-size", "clothing-size"] },
			fixture: { field: "size" },
		},
	},
] as const;

/**
 * Price band bounds per channel currency. Saleor filters on the raw amount in the channel
 * currency, so one set of numbers cannot serve every market (`200` is $200 but ¥200).
 * Bands stay static per currency: dynamic ranges flicker as the page sample changes.
 */
const PRICE_BAND_BOUNDS: Record<string, readonly [number, number, number]> = {
	JPY: [5000, 10000, 20000],
	KRW: [50000, 100000, 200000],
	PLN: [200, 400, 800],
};
const DEFAULT_PRICE_BAND_BOUNDS = [50, 100, 200] as const;

export type PriceRangeOption = { label: string; value: string };

function formatBandAmount(amount: number, currency: string, locale: string): string {
	return new Intl.NumberFormat(locale, {
		style: "currency",
		currency,
		minimumFractionDigits: 0,
		maximumFractionDigits: 2,
	}).format(amount);
}

/** Display label for a `min-max` / `min-` price token, in the currency the filter applies to. */
export function formatPriceRangeLabel(value: string, currency: string, locale: string): string {
	const [minStr, maxStr] = value.split("-");
	const min = Number(minStr) || 0;
	const max = maxStr ? Number(maxStr) : undefined;
	if (max === undefined || Number.isNaN(max)) return `${formatBandAmount(min, currency, locale)}+`;
	if (min === 0) return `Under ${formatBandAmount(max, currency, locale)}`;
	return `${formatBandAmount(min, currency, locale)} - ${formatBandAmount(max, currency, locale)}`;
}

/** Price bands for a channel currency; `locale` is BCP 47 (e.g. `ja-JP`). */
export function priceRangesFor(currency: string, locale: string): PriceRangeOption[] {
	const [low, mid, high] = PRICE_BAND_BOUNDS[currency.toUpperCase()] ?? DEFAULT_PRICE_BAND_BOUNDS;
	return [`0-${low}`, `${low}-${mid}`, `${mid}-${high}`, `${high}-`].map((value) => ({
		value,
		label: formatPriceRangeLabel(value, currency, locale),
	}));
}

export function getPlpFacetByParam(param: string): PlpFacetConfig | undefined {
	return PLP_FACETS.find((facet) => facet.param === param);
}

/** Normalize URL / attribute tokens to Saleor-style value slugs. */
export function normalizeFacetValueSlug(token: string): string {
	return token.trim().toLowerCase().replace(/\s+/g, "-");
}

/** Parse a comma-separated facet param into unique normalized slugs. */
export function parseFacetParam(raw: string | null | undefined): string[] {
	if (!raw) return [];
	const seen = new Set<string>();
	const out: string[] = [];
	for (const part of raw.split(",")) {
		const slug = normalizeFacetValueSlug(part);
		if (!slug || seen.has(slug)) continue;
		seen.add(slug);
		out.push(slug);
	}
	return out;
}

/** True when `slug` is configured as a color-like PLP facet attribute. */
export function isPlpColorFacetSlug(slug: string): boolean {
	const normalized = slug.toLowerCase();
	const color = PLP_FACETS.find((f) => f.param === "colors");
	if (!color) return false;
	return (
		normalized === color.attributeSlug ||
		color.attributeAliases.some((alias) => alias.toLowerCase() === normalized)
	);
}

/** True when `slug` is configured as a size-like PLP facet attribute. */
export function isPlpSizeFacetSlug(slug: string): boolean {
	const normalized = slug.toLowerCase();
	const size = PLP_FACETS.find((f) => f.param === "sizes");
	if (!size) return false;
	return (
		normalized === size.attributeSlug ||
		size.attributeAliases.some((alias) => alias.toLowerCase() === normalized)
	);
}
