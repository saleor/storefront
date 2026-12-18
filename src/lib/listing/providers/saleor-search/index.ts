import "server-only";

import type { Client } from "typesense";
import { localeConfig, resolveLocaleFromSlug } from "@/config/locale";
import { canonicalSortId } from "@/lib/listing/query";
import type { ListingProvider } from "@/lib/listing/provider";
import {
	entityPath,
	filterValue,
	languageSettings,
	productPrices,
	searchOrExplain,
	toMinorUnits,
	type CategoryDoc,
	type CollectionDoc,
	type ProductDoc,
	type SaleorSearchSettings,
	type SearchFacet,
} from "@/lib/saleor-search";
import { getSaleorSearchCategories, getSaleorSearchSettings } from "@/lib/custom/saleor-search";
import { saleorSearchServerClient } from "@/lib/saleor-search/server";
import { buildStorefrontPath } from "@/lib/storefront-path";
import {
	SORT_IDS,
	type FacetValueView,
	type FacetView,
	type ListingQuery,
	type ListingResult,
	type ProductCardView,
	type SortId,
} from "@/lib/storefront/contract/listing";

/** Any sort the settings may name. Which ones a listing offers comes from the settings. */
const SORTS = SORT_IDS.filter((sort) => sort !== "featured");

/** All products has no query text, so "Relevance" names nothing: the default shows as "Featured". */
const BROWSE_SORTS = SORTS.filter((sort) => sort !== "relevance");

/** Settings sort ids the storefront's own ids do not already alias. */
const SETTINGS_SORT_ALIASES: Record<string, SortId> = { "name-asc": "name" };

function sortIdOf(settingsId: string): SortId | undefined {
	return canonicalSortId(settingsId) ?? SETTINGS_SORT_ALIASES[settingsId];
}

const DISPLAYS = new Set(["list", "swatch", "range", "boolean", "hierarchy"]);

function displayOf(facet: SearchFacet): string {
	return DISPLAYS.has(facet.display) ? facet.display : "list";
}

/**
 * `categories.lvl0` → the hierarchy's base field and its level fields, one per level the
 * categories index holds. A level the index lacks would fail the search, so without that index
 * only the configured field is asked for.
 */
function hierarchyOf(facet: SearchFacet, categories: readonly CategoryDoc[]) {
	const base = facet.field.replace(/\.lvl\d+$/, "");
	if (categories.length === 0) return { base, fields: [facet.field] };
	const depth = Math.max(...categories.map((category) => category.level ?? 0)) + 1;
	return { base, fields: Array.from({ length: depth }, (_, level) => `${base}.lvl${level}`) };
}

/** `"10..50"`, `"10.."`, `"..50"` → its sides; anything else → null. */
function parseRange(raw: string | undefined): { min?: string; max?: string } | null {
	const match = raw?.match(/^(.*)\.\.(.*)$/);
	if (!match || (!match[1] && !match[2])) return null;
	return { ...(match[1] && { min: match[1] }), ...(match[2] && { max: match[2] }) };
}

type FacetCount = {
	field_name: unknown;
	counts: Array<{ value: string; count: number }>;
	stats?: { min?: number; max?: number };
};

const DAY_SECONDS = 86400;

/**
 * A range side as the engine compares it. A `YYYY-MM-DD` date is Unix seconds; a max covers its
 * whole day. Money is typed in the currency's units and compared in minor units.
 */
function rangeBound(
	value: string | undefined,
	side: "min" | "max",
	facet: SearchFacet,
	fractionDigits: number,
): number | null {
	if (!value) return null;
	if (facet.valueType === "date") {
		const ms = Date.parse(`${value}T00:00:00Z`);
		return Number.isFinite(ms) ? ms / 1000 + (side === "max" ? DAY_SECONDS - 1 : 0) : null;
	}
	const number = Number(value);
	if (!Number.isFinite(number)) return null;
	return facet.valueType === "money" ? toMinorUnits(number, fractionDigits) : number;
}

function rangeFilter(
	facet: SearchFacet,
	range: { min?: string; max?: string },
	fractionDigits: number,
): string | null {
	const min = rangeBound(range.min, "min", facet, fractionDigits);
	const max = rangeBound(range.max, "max", facet, fractionDigits);
	const sides = [
		min != null ? `${facet.field}:>=${min}` : null,
		max != null ? `${facet.field}:<=${max}` : null,
	].filter(Boolean);
	return sides.length > 0 ? sides.join(" && ") : null;
}

function isoDate(seconds: number): string {
	return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function toCard(product: ProductDoc, query: ListingQuery, fractionDigits: number): ProductCardView {
	const { price = 0, priceStop = null } = productPrices(product, fractionDigits);
	const name = product.productName;
	const references = Object.values(product.references ?? {})
		.flat()
		.flatMap((reference) => {
			const path = entityPath(reference.entity, reference.slug);
			return path
				? [{ name: reference.name, href: buildStorefrontPath(query.locale, query.channel, path) }]
				: [];
		});
	return {
		id: product.productId,
		name,
		slug: product.slug,
		price,
		priceStop,
		currency: product.currency ?? localeConfig.fallbackCurrency,
		localeBcp47: resolveLocaleFromSlug(query.locale).bcp47,
		image: product.media?.[0]?.url ?? "/placeholder.svg",
		imageAlt: name,
		href: buildStorefrontPath(query.locale, query.channel, `/products/${encodeURIComponent(product.slug)}`),
		hasVariants: (Number(product.variantsCount) || 0) > 1,
		// A reference without a page of its own (a variant) has no link
		...(references.length > 0 && { references }),
		...(product.swatches && {
			colors: Object.values(product.swatches)
				.flat()
				.map((swatch) => ({
					name: swatch.name,
					slug: swatch.name,
					hex: swatch.hex ?? "",
					...(swatch.image && { image: swatch.image }),
				})),
		}),
	};
}

/**
 * Every level of a hierarchy merged into one tree. A value is a full path ("Apparel > Shirts");
 * its parent is the path minus the last segment.
 */
function toTree(
	facet: SearchFacet,
	categoryList: readonly CategoryDoc[],
	counts: Map<string, FacetCount>,
	query: ListingQuery,
): FacetView | null {
	const { base, fields } = hierarchyOf(facet, categoryList);
	const values: FacetValueView[] = fields.flatMap((field) =>
		(counts.get(field)?.counts ?? []).map(({ value, count }) => {
			const parts = value.split(" > ");
			return {
				value,
				label: parts.at(-1) ?? value,
				count,
				selected: query.selections[field]?.includes(value) ?? false,
				field,
				parent: parts.slice(0, -1).join(" > ") || undefined,
			};
		}),
	);
	return values.length > 0
		? { id: base, labelKey: "category", label: facet.label, control: "tree", values }
		: null;
}

function toFacet(
	facet: SearchFacet,
	count: FacetCount | undefined,
	query: ListingQuery,
	fractionDigits: number,
): FacetView | null {
	if (!count || count.counts.length === 0) return null;
	const display = displayOf(facet);
	const base = { id: facet.field, labelKey: facet.field, label: facet.label };
	if (display === "range") {
		// Bounds come from the engine's stats, which only a numeric field has
		const { min, max } = count.stats ?? {};
		if (min == null || max == null) return null;
		const scale = facet.valueType === "money" ? 10 ** fractionDigits : 1;
		const bounds =
			facet.valueType === "date"
				? { min: isoDate(min), max: isoDate(max) }
				: { min: String(Math.floor(min / scale)), max: String(Math.ceil(max / scale)) };
		return { ...base, control: "range", values: [], bounds };
	}
	const selected = new Set(query.selections[facet.field] ?? []);
	const values = count.counts.map(({ value, count: n }) => {
		const swatch = display === "swatch" ? facet.swatches?.[value] : undefined;
		return {
			value,
			label: value,
			count: n,
			selected: selected.has(value),
			...(swatch?.hex && { hex: swatch.hex }),
			...(swatch?.image && { image: swatch.image }),
		};
	});
	const control = display === "boolean" ? "boolean" : display === "swatch" ? "swatch" : "chip";
	return { ...base, control, values };
}

/** The category's full path ("Apparel > Shirts"), its value in the hierarchy facet. */
function categoryPath(category: CategoryDoc): string {
	return [...(category.path ?? []), category.categoryName].join(" > ");
}

function emptyListing(query: ListingQuery, sorts: SortId[] = []): ListingResult {
	const number = query.page.mode === "offset" ? query.page.number : 1;
	return {
		items: [],
		facets: [],
		sorts,
		page: { mode: "offset", number, hasNextPage: false, hasPreviousPage: number > 1 },
		total: { value: 0, exact: true },
	};
}

export function createSaleorSearchListingProvider({
	settings = getSaleorSearchSettings,
	client = saleorSearchServerClient,
	categories: loadCategories = getSaleorSearchCategories,
}: {
	settings?: () => Promise<SaleorSearchSettings>;
	client?: (searchHost: string) => Promise<Client>;
	categories?: (searchHost: string, index: string) => Promise<CategoryDoc[]>;
} = {}): ListingProvider {
	async function loadOrThrow(query: ListingQuery): Promise<ListingResult | null> {
		const all = await settings();
		const language = languageSettings(all, query.channel, query.locale);
		if (!language) throw new Error(`Channel ${query.channel} has no search indexes yet`);
		const { fractionDigits } = all.channels[query.channel]!;
		const engine = await client(all.searchHost);
		// Display settings, not search parameters
		const { facets, sorts, attributes: _attributes, ...params } = language.products;

		const hierarchy = facets.find((facet) => displayOf(facet) === "hierarchy");
		const categories =
			hierarchy && language.indexes.categories
				? await loadCategories(all.searchHost, language.indexes.categories)
				: [];
		const facetBy = [
			...new Set(
				facets.flatMap((facet) =>
					facet === hierarchy ? hierarchyOf(facet, categories).fields : [facet.field],
				),
			),
		];
		const rangeFacets = new Map(
			facets.filter((facet) => displayOf(facet) === "range").map((facet) => [facet.field, facet]),
		);

		const filters: string[] = [];
		let q = "*";
		let collectionOrder: string | undefined;
		/** The facet value the page fixes: its category or collection. */
		let pinned: { facetId: string; value: string } | undefined;
		if (query.surface.kind === "search") {
			q = query.surface.text;
		} else if (query.surface.kind === "category") {
			if (!language.indexes.categories) {
				throw new Error("Category pages need a categories index in the search settings");
			}
			const slug = query.surface.slug;
			const category = categories.find((doc) => doc.slug === slug);
			if (!category) return null;
			if (hierarchy)
				pinned = { facetId: hierarchyOf(hierarchy, categories).base, value: categoryPath(category) };
			// The category and its subcategories: products list every parent in `categoryIds`
			filters.push(`categoryIds:=[${filterValue(category.id)}]`);
		} else if (query.surface.kind === "collection") {
			if (!language.indexes.collections) {
				throw new Error("Collection pages need a collections index in the search settings");
			}
			const index = language.indexes.collections;
			const bySlug = `slug:=${filterValue(query.surface.slug)}`;
			const { hits } = await searchOrExplain(index, () =>
				engine
					.collections<CollectionDoc>(index)
					.documents()
					.search({ q: "*", filter_by: bySlug, per_page: 1 }),
			);
			const collection = hits?.[0]?.document;
			if (!collection) return null;
			pinned = { facetId: "collections", value: collection.collectionName };
			filters.push(`collectionIds:=[${filterValue(collection.id)}]`);
			collectionOrder = `collectionPositions.${collection.id}:asc`;
		}

		// Only the settings' filters: a Saleor-style `?colors=` URL must not 400 the engine
		const allowed = new Set(facetBy);
		const ranges = new Map<string, { min?: string; max?: string }>();
		for (const [field, values] of Object.entries(query.selections)) {
			if (!allowed.has(field) || values.length === 0) continue;
			if (rangeFacets.has(field)) {
				const range = parseRange(values[0]);
				if (range) ranges.set(field, range);
				continue;
			}
			filters.push(`${field}:=[${values.map(filterValue).join(",")}]`);
		}
		for (const [field, range] of Object.entries(query.range ?? {})) {
			if (!range || !rangeFacets.has(field) || ranges.has(field)) continue;
			ranges.set(field, {
				...(range.min != null && { min: String(range.min) }),
				...(range.max != null && { max: String(range.max) }),
			});
		}
		const rangeFilters = [...ranges].flatMap(
			([field, range]) => rangeFilter(rangeFacets.get(field)!, range, fractionDigits) ?? [],
		);

		const offered = sorts.filter((sort) => {
			const id = sortIdOf(sort.id);
			const surfaceSorts = query.surface.kind === "all" || collectionOrder ? BROWSE_SORTS : SORTS;
			return id && surfaceSorts.includes(id);
		});
		const chosen = query.sort && sorts.find((sort) => sortIdOf(sort.id) === query.sort);
		// A collection's default is the merchant's order
		const sortBy = chosen ? chosen.sort_by : (collectionOrder ?? sorts[0]?.sort_by);
		const number = query.page.mode === "offset" ? query.page.number : 1;
		const documentsApi = engine.collections<ProductDoc>(language.indexes.products).documents();
		const allFilters = [...filters, ...rangeFilters];
		const searches = searchOrExplain(language.indexes.products, () =>
			Promise.all([
				documentsApi.search({
					q,
					...params,
					...(facetBy.length > 0 && { facet_by: facetBy.join(",") }),
					...(sortBy && { sort_by: sortBy }),
					...(allFilters.length > 0 && { filter_by: allFilters.join(" && ") }),
					page: number,
					per_page: query.pageSize,
				}),
				// A chosen range narrows its own min and max: bounds come from a search without the
				// ranges, so the shopper can widen a range again
				rangeFilters.length > 0
					? documentsApi.search({
							q,
							...params,
							facet_by: [...rangeFacets.keys()].join(","),
							...(filters.length > 0 && { filter_by: filters.join(" && ") }),
							per_page: 0,
						})
					: null,
			]),
		);
		// A collection with no products yet has no position field, so the engine rejects its sort
		const found = await searches.catch((error: unknown) => {
			if (sortBy === collectionOrder && String(error).includes("collectionPositions.")) return null;
			throw error;
		});
		if (!found)
			return emptyListing(
				query,
				offered.map((sort) => sortIdOf(sort.id)!),
			);
		const [products, unranged] = found;

		const counts = new Map(
			((products.facet_counts ?? []) as FacetCount[]).map((count) => [String(count.field_name), count]),
		);
		for (const count of (unranged?.facet_counts ?? []) as FacetCount[]) {
			const field = String(count.field_name);
			if (rangeFacets.has(field)) counts.set(field, count);
		}
		return {
			items: (products.grouped_hits ?? []).flatMap((group) =>
				group.hits[0] ? [toCard(group.hits[0].document, query, fractionDigits)] : [],
			),
			// In the settings' order
			facets: facets.flatMap((facet) => {
				const view =
					facet === hierarchy
						? toTree(facet, categories, counts, query)
						: toFacet(facet, counts.get(facet.field), query, fractionDigits);
				if (!view) return [];
				// The page's own category or collection: a chip that leaves for all products, not a filter
				return view.id === pinned?.facetId
					? {
							...view,
							pinned: {
								value: pinned.value,
								href: buildStorefrontPath(query.locale, query.channel, "/products"),
							},
						}
					: view;
			}),
			sorts: offered.map((sort) => sortIdOf(sort.id)!),
			page: {
				mode: "offset",
				number,
				hasNextPage: number * query.pageSize < products.found,
				hasPreviousPage: number > 1,
			},
			total: { value: products.found, exact: true },
		};
	}

	return {
		id: "saleor-search",
		capabilities: {
			surfaces: ["all", "search", "category", "collection"],
			facetCounts: true,
			pagination: "offset",
			sorts: { all: BROWSE_SORTS, search: SORTS, category: SORTS, collection: BROWSE_SORTS },
		},
		freshness: { kind: "ttl", profile: "listingTtl" },
		async load(query): Promise<ListingResult | null> {
			try {
				return await loadOrThrow(query);
			} catch (error) {
				// A query the engine rejects (a field missing from the index) shows as empty; an outage
				// or a configuration error throws, as the listing contract asks (the error page shows it)
				if ((error as { httpStatus?: number } | null)?.httpStatus !== 400) throw error;
				console.error(
					`[search] ${query.surface.kind} listing query rejected (${query.channel}/${query.locale})`,
					error,
				);
				return emptyListing(query);
			}
		},
	};
}

export const saleorSearchListingProvider = createSaleorSearchListingProvider();
