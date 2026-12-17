import "server-only";

import type { Client } from "typesense";
import { localeConfig, resolveLocaleFromSlug } from "@/config/locale";
import { getColorHex } from "@/lib/colors";
import { canonicalSortId } from "@/lib/listing/query";
import type { ListingProvider } from "@/lib/listing/provider";
import {
	entityPath,
	filterValue,
	languageSettings,
	type CategoryDoc,
	type LanguageSettings,
	type ProductDoc,
	type SaleorSearchSettings,
	type SearchFacet,
} from "@/lib/saleor-search";
import { getSaleorSearchSettings } from "@/lib/custom/saleor-search-settings";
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

// ponytail: fixed depth; read it from the settings if a store nests categories deeper
const HIERARCHY_DEPTH = 5;

/** `categories.lvl0` → the hierarchy's base field and its level fields (`categories.lvl0`..`lvl4`). */
function hierarchyOf(facet: SearchFacet) {
	const base = facet.field.replace(/\.lvl\d+$/, "");
	return { base, fields: Array.from({ length: HIERARCHY_DEPTH }, (_, level) => `${base}.lvl${level}`) };
}

/** `"10..50"`, `"10.."`, `"..50"` → its sides; anything else → null. */
function parseRange(raw: string | undefined): { min?: string; max?: string } | null {
	const match = raw?.match(/^(.*)\.\.(.*)$/);
	if (!match || (!match[1] && !match[2])) return null;
	return { ...(match[1] && { min: match[1] }), ...(match[2] && { max: match[2] }) };
}

function compareValues(a: string, b: string): number {
	const [x, y] = [Number(a), Number(b)];
	return Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b);
}

/** Saleor indexes a boolean attribute as `"Waterproof: Yes"`; the filter title already names it. */
function valueLabel(value: string): string {
	const separator = value.lastIndexOf(": ");
	return separator === -1 ? value : value.slice(separator + 2);
}

type FacetCount = {
	field_name: unknown;
	counts: Array<{ value: string; count: number }>;
	stats?: { min?: number; max?: number };
};

/**
 * Range filters. A numeric field filters by bounds; a string field (a date, a number the index
 * stores as text) cannot, so its values inside the range are listed instead. One extra request,
 * only when a range is chosen, reads which kind each field is and its values.
 */
async function rangeFilters(
	engine: Client,
	language: LanguageSettings,
	ranges: Map<string, { min?: string; max?: string }>,
): Promise<string[]> {
	const result = await engine
		.collections<ProductDoc>(language.indexes.products)
		.documents()
		.search({
			q: "*",
			query_by: language.products.query_by,
			per_page: 0,
			facet_by: [...ranges.keys()].join(","),
			max_facet_values: 250,
		});
	return ((result.facet_counts ?? []) as FacetCount[]).flatMap((facet) => {
		const field = String(facet.field_name);
		const range = ranges.get(field);
		if (!range) return [];
		if (facet.stats?.min != null) {
			const sides = [
				Number.isFinite(Number(range.min)) && range.min ? `${field}:>=${Number(range.min)}` : null,
				Number.isFinite(Number(range.max)) && range.max ? `${field}:<=${Number(range.max)}` : null,
			].filter(Boolean);
			return sides.length > 0 ? [sides.join(" && ")] : [];
		}
		const inside = facet.counts
			.map(({ value }) => value)
			.filter(
				(value) =>
					(!range.min || compareValues(value, range.min) >= 0) &&
					(!range.max || compareValues(value, range.max) <= 0),
			);
		// No value inside: a filter on the range text itself matches nothing, as it should
		const values = inside.length > 0 ? inside : [`${range.min ?? ""}..${range.max ?? ""}`];
		return [`${field}:=[${values.map(filterValue).join(",")}]`];
	});
}

function toCard(product: ProductDoc, query: ListingQuery): ProductCardView {
	const price = product.minPrice ?? product.price ?? 0;
	const name = product.productName ?? "";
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
		priceStop: product.maxPrice != null && product.maxPrice !== price ? product.maxPrice : null,
		currency: product.currency ?? localeConfig.fallbackCurrency,
		localeBcp47: resolveLocaleFromSlug(query.locale).bcp47,
		image: product.media?.[0]?.url ?? "/placeholder.svg",
		imageAlt: name,
		href: buildStorefrontPath(query.locale, query.channel, `/products/${encodeURIComponent(product.slug)}`),
		hasVariants: (Number(product.variantsCount) || 0) > 1,
		...(references.length > 0 && { references }),
	};
}

/**
 * Every level of a hierarchy merged into one tree. A value is a full path ("Apparel > Shirts");
 * its parent is the path minus the last segment. On a category page the counts come from inside
 * that category; the page category is selected and every node with a known category page
 * navigates there, since the route fixes the category and a filter toggle would only empty it.
 */
function toTree(
	facet: SearchFacet,
	counts: Map<string, FacetCount>,
	query: ListingQuery,
	pageCategory?: string,
	categoryHrefs?: ReadonlyMap<string, string>,
): FacetView | null {
	const { base, fields } = hierarchyOf(facet);
	const values: FacetValueView[] = fields.flatMap((field) =>
		(counts.get(field)?.counts ?? []).map(({ value, count }) => {
			const parts = value.split(" > ");
			const href = categoryHrefs?.get(value);
			return {
				value,
				label: parts.at(-1) ?? value,
				count,
				selected: value === pageCategory || (query.selections[field]?.includes(value) ?? false),
				field,
				parent: parts.slice(0, -1).join(" > ") || undefined,
				...(href && { href }),
			};
		}),
	);
	return values.length > 0
		? { id: base, labelKey: "category", label: facet.label, control: "tree", values }
		: null;
}

function toFacet(facet: SearchFacet, count: FacetCount | undefined, query: ListingQuery): FacetView | null {
	if (!count || count.counts.length === 0) return null;
	const display = displayOf(facet);
	const base = { id: facet.field, labelKey: facet.field, label: facet.label };
	if (display === "range") {
		const sorted = count.counts.map(({ value }) => value).sort(compareValues);
		const bounds =
			count.stats?.min != null && count.stats.max != null
				? { min: String(Math.floor(count.stats.min)), max: String(Math.ceil(count.stats.max)) }
				: { min: sorted[0], max: sorted.at(-1) ?? sorted[0] };
		return { ...base, control: "range", values: [], bounds };
	}
	const selected = new Set(query.selections[facet.field] ?? []);
	const values = count.counts.map(({ value, count: n }) => {
		const hex = display === "swatch" ? getColorHex({ name: value }) : undefined;
		return {
			value,
			label: display === "boolean" ? valueLabel(value) : value,
			count: n,
			selected: selected.has(value),
			...(hex && { hex }),
		};
	});
	const control = display === "boolean" ? "boolean" : display === "swatch" ? "swatch" : "chip";
	return { ...base, control, values };
}

/** Every category doc of the index. `slug` is not filterable, so the page category is matched here. */
async function listCategories(engine: Client, index: string): Promise<CategoryDoc[]> {
	const documents = engine.collections<CategoryDoc>(index).documents();
	const categories: CategoryDoc[] = [];
	for (let page = 1; ; page++) {
		const result = await documents.search({ q: "*", query_by: "categoryName", per_page: 100, page });
		categories.push(...(result.hits ?? []).map((hit) => hit.document));
		if (page * 100 >= result.found) return categories;
	}
}

/** The category's full path ("Apparel > Shirts"), its value in the hierarchy facet. */
function categoryPath(category: CategoryDoc): string {
	return [...(category.path ?? []), category.categoryName].join(" > ");
}

export function createSaleorSearchListingProvider({
	settings = getSaleorSearchSettings,
	client = saleorSearchServerClient,
}: {
	settings?: () => Promise<SaleorSearchSettings>;
	client?: (searchHost: string) => Promise<Client>;
} = {}): ListingProvider {
	return {
		id: "saleor-search",
		capabilities: {
			surfaces: ["all", "search", "category"],
			facetCounts: true,
			pagination: "offset",
			sorts: { all: BROWSE_SORTS, search: SORTS, category: SORTS },
		},
		freshness: { kind: "ttl", profile: "listingTtl" },
		async load(query): Promise<ListingResult | null> {
			const all = await settings();
			const language = languageSettings(all, query.channel, query.locale);
			if (!language) throw new Error(`Channel ${query.channel} has no search indexes yet`);
			const engine = await client(all.searchHost);
			const { facets, sorts, ...params } = language.products;

			const hierarchy = facets.find((facet) => displayOf(facet) === "hierarchy");
			const facetBy = [
				...new Set(
					facets.flatMap((facet) => (facet === hierarchy ? hierarchyOf(facet).fields : [facet.field])),
				),
			];
			const rangeFields = new Set(
				facets.filter((facet) => displayOf(facet) === "range").map((facet) => facet.field),
			);

			const filters: string[] = [];
			let q = "*";
			let pageCategory: string | undefined;
			let categoryHrefs: Map<string, string> | undefined;
			if (query.surface.kind === "search") {
				q = query.surface.text;
			} else if (query.surface.kind === "category") {
				if (!language.indexes.categories || !hierarchy) {
					throw new Error(
						"Category pages need a categories index and a hierarchy filter in the search settings",
					);
				}
				const categories = await listCategories(engine, language.indexes.categories);
				const slug = query.surface.slug;
				const category = categories.find((doc) => doc.slug === slug);
				if (!category) return null;
				pageCategory = categoryPath(category);
				categoryHrefs = new Map(
					categories.flatMap((doc) => {
						const path = entityPath("Category", doc.slug);
						return path
							? [[categoryPath(doc), buildStorefrontPath(query.locale, query.channel, path)] as const]
							: [];
					}),
				);
				filters.push(
					`${hierarchyOf(hierarchy).base}.lvl${category.level ?? 0}:=${filterValue(pageCategory)}`,
				);
			}

			// Only the settings' filters: a Saleor-style `?colors=` URL must not 400 the engine
			const allowed = new Set(facetBy);
			const ranges = new Map<string, { min?: string; max?: string }>();
			for (const [field, values] of Object.entries(query.selections)) {
				if (!allowed.has(field) || values.length === 0) continue;
				if (rangeFields.has(field)) {
					const range = parseRange(values[0]);
					if (range) ranges.set(field, range);
					continue;
				}
				filters.push(`${field}:=[${values.map(filterValue).join(",")}]`);
			}
			for (const [field, range] of Object.entries(query.range ?? {})) {
				if (!range || !rangeFields.has(field) || ranges.has(field)) continue;
				ranges.set(field, {
					...(range.min != null && { min: String(range.min) }),
					...(range.max != null && { max: String(range.max) }),
				});
			}
			if (ranges.size > 0) filters.push(...(await rangeFilters(engine, language, ranges)));

			const offered = sorts.filter((sort) => {
				const id = sortIdOf(sort.id);
				return id && (query.surface.kind === "all" ? BROWSE_SORTS : SORTS).includes(id);
			});
			const chosen = query.sort && sorts.find((sort) => sortIdOf(sort.id) === query.sort);
			const sortBy = (chosen || sorts[0])?.sort_by;
			const number = query.page.mode === "offset" ? query.page.number : 1;
			const products = await engine
				.collections<ProductDoc>(language.indexes.products)
				.documents()
				.search({
					q,
					...params,
					...(facetBy.length > 0 && { facet_by: facetBy.join(",") }),
					...(sortBy && { sort_by: sortBy }),
					...(filters.length > 0 && { filter_by: filters.join(" && ") }),
					page: number,
					per_page: query.pageSize,
				});

			const counts = new Map(
				((products.facet_counts ?? []) as FacetCount[]).map((count) => [String(count.field_name), count]),
			);
			return {
				items: (products.grouped_hits ?? []).flatMap((group) =>
					group.hits[0] ? [toCard(group.hits[0].document, query)] : [],
				),
				// In the settings' order
				facets: facets.flatMap(
					(facet) =>
						(facet === hierarchy
							? toTree(facet, counts, query, pageCategory, categoryHrefs)
							: toFacet(facet, counts.get(facet.field), query)) ?? [],
				),
				sorts: offered.map((sort) => sortIdOf(sort.id)!),
				page: {
					mode: "offset",
					number,
					hasNextPage: number * query.pageSize < products.found,
					hasPreviousPage: number > 1,
				},
				total: { value: products.found, exact: true },
			};
		},
	};
}

export const saleorSearchListingProvider = createSaleorSearchListingProvider();
