import { describe, expect, it } from "vitest";
import type { Client } from "typesense";
import { runListingProviderContract } from "@/lib/listing/testing";
import type { SaleorSearchSettings } from "@/lib/saleor-search";
import type { ListingQuery } from "@/lib/storefront/contract/listing";
import { createSaleorSearchListingProvider } from "./index";

type Params = {
	facet_by?: string;
	filter_by?: string;
	page?: number;
	per_page?: number;
	sort_by?: string;
	max_facet_values?: number;
};

const CATALOG = Array.from({ length: 15 }, (_, index) => ({
	productId: `p-${index}`,
	productName: `Product ${index}`,
	variantName: "M",
	slug: `product-${index}`,
	// Minor units: 1099 is 10.99
	minPrice: 1099 + index * 100,
	maxPrice: 1099 + index * 100,
	currency: "USD",
	fractionDigits: 2,
	media: [{ type: "IMAGE", url: `https://example.com/${index}.png` }],
	references:
		index === 0
			? {
					brand: [{ entity: "Page", id: "UGFnZTo2", name: "CozyNest", slug: "cozynest" }],
					variant: [{ entity: "ProductVariant", id: "UHJvZHVjdFZhcmlhbnQ6MQ==", name: "M" }],
				}
			: undefined,
	swatches:
		index === 0
			? {
					color: [
						{ name: "Navy", hex: "#000080" },
						{ name: "Plaid", image: "https://example.com/plaid.png" },
					],
				}
			: undefined,
}));

const SETTINGS: SaleorSearchSettings = {
	version: 1,
	updatedAt: "2026-12-17T00:00:00Z",
	searchHost: "https://search.example.com/search",
	channels: {
		"default-channel": {
			defaultLanguage: "en",
			currency: "USD",
			fractionDigits: 2,
			languages: {
				en: {
					indexes: { products: "en_products", categories: "en_categories", collections: "en_collections" },
					products: {
						query_by: "productName",
						group_by: "productId",
						facets: [
							{ field: "categories.lvl0", label: "Category", display: "hierarchy" },
							{ field: "collections", label: "Collection", display: "list" },
							{ field: "inStock", label: "In stock", display: "boolean" },
							{ field: "price", label: "Price", display: "range", valueType: "money" },
							{
								field: "dates.release-date",
								label: "Release Date",
								display: "range",
								valueType: "date",
							},
							{ field: "booleans.waterproof", label: "Waterproof", display: "boolean" },
							{
								field: "texts.color",
								label: "Color",
								display: "swatch",
								swatches: { Navy: { hex: "#000080" }, Plaid: { image: "https://example.com/plaid.png" } },
							},
							{ field: "colors", label: "Colors", display: "carousel" },
						],
						sorts: [
							{ id: "relevance", label: "Relevance", sort_by: "inStock:desc,_text_match:desc" },
							{ id: "price-desc", label: "Price: high to low", sort_by: "price:desc" },
							{ id: "name-asc", label: "Name", sort_by: "productName:asc" },
							{ id: "rating", label: "Rating", sort_by: "rating:desc" },
						],
					},
				},
			},
		},
	},
};

const calls: Array<{ collection: string; params: Params }> = [];

const FACET_COUNTS = [
	{
		field_name: "collections",
		counts: [
			{ value: "Summer Picks", count: 4 },
			{ value: "Empty", count: 1 },
		],
	},
	{
		field_name: "texts.color",
		counts: [
			{ value: "Navy", count: 4 },
			{ value: "Plaid", count: 1 },
			{ value: "Teal", count: 1 },
		],
	},
	{ field_name: "colors", counts: [{ value: "blue", count: 4 }] },
	{ field_name: "price", counts: [{ value: "10", count: 1 }], stats: { min: 999, max: 2450 } },
	{
		field_name: "dates.release-date",
		counts: [
			{ value: "1685577600", count: 2 },
			{ value: "1640995200", count: 4 },
		],
		// 2022-01-01 and 2023-06-01, UTC
		stats: { min: 1640995200, max: 1685577600 },
	},
	{
		field_name: "booleans.waterproof",
		counts: [
			{ value: "true", count: 3 },
			{ value: "false", count: 2 },
		],
	},
	{ field_name: "inStock", counts: [{ value: "true", count: 15 }] },
	{ field_name: "categories.lvl0", counts: [{ value: "Apparel", count: 9 }] },
	{ field_name: "categories.lvl1", counts: [{ value: "Apparel > Shirts", count: 6 }] },
	{
		field_name: "categories.lvl2",
		counts: [
			{ value: "Apparel > Shirts > T-shirts", count: 4 },
			{ value: "Apparel > Shirts > Polo shirts", count: 2 },
		],
	},
];

const category = (id: string, slug: string, categoryName: string, path: string[]) => ({
	id,
	slug,
	categoryName,
	level: path.length,
	path,
});

/** The categories index; category `missing` is absent. */
const CATEGORIES = [
	category("c-tshirts", "t-shirts", "T-shirts", ["Apparel", "Shirts"]),
	category("c-apparel", "apparel", "Apparel", []),
	category("c-shirts", "shirts", "Shirts", ["Apparel"]),
	category("c-polo", "polo-shirts-2", "Polo shirts", ["Apparel", "Shirts"]),
];

/** The collections index; `empty` has no products yet. */
const COLLECTIONS = [
	{ id: "c-summer==", slug: "summer-picks", collectionName: "Summer Picks" },
	{ id: "c-empty", slug: "empty", collectionName: "Empty" },
];

/** Stub engine: every search pages through CATALOG. */
function stubClient(): Client {
	return {
		collections: (collection: string) => ({
			documents: () => ({
				search: async (params: Params) => {
					calls.push({ collection, params });
					if (collection === "en_collections") {
						const found = COLLECTIONS.filter(
							(doc) => !params.filter_by || params.filter_by === `slug:=\`${doc.slug}\``,
						);
						return { found: found.length, hits: found.map((document) => ({ document })) };
					}
					// An empty collection has no position field to sort by, as the engine says
					if (params.sort_by?.startsWith("collectionPositions.c-empty")) {
						throw new Error(
							"Could not find a field named `collectionPositions.c-empty` in the schema for sorting.",
						);
					}
					const perPage = params.per_page ?? 10;
					const start = ((params.page ?? 1) - 1) * perPage;
					const requested = new Set(params.facet_by?.split(","));
					// A price range narrows the price stats, as the engine does
					const priced = params.filter_by?.includes("price:");
					return {
						found: CATALOG.length,
						grouped_hits: CATALOG.slice(start, start + perPage).map((document) => ({
							group_key: [document.productId],
							hits: [{ document }],
						})),
						facet_counts: FACET_COUNTS.filter((count) => requested.has(count.field_name)).map((count) =>
							priced && count.field_name === "price" ? { ...count, stats: { min: 2000, max: 3000 } } : count,
						),
					};
				},
			}),
		}),
	} as unknown as Client;
}

/** Channel `boom` is not in the settings, so the provider throws before searching. */
const provider = createSaleorSearchListingProvider({
	settings: async () => SETTINGS,
	client: async () => stubClient(),
	categories: async () => CATEGORIES,
});

const query: ListingQuery = {
	surface: { kind: "search", text: "tee" },
	channel: "default-channel",
	locale: "en",
	selections: {},
	page: { mode: "offset", number: 1 },
	pageSize: 12,
};

/** The listing search, the one that pages; a helper search without the ranges may run beside it. */
const productSearch = () =>
	calls.filter((call) => call.collection === "en_products" && call.params.page !== undefined).at(-1)?.params;
const helperSearch = () =>
	calls.filter((call) => call.collection === "en_products" && call.params.page === undefined).at(-1)?.params;

describe("saleor-search listing provider", () => {
	runListingProviderContract(provider, { query });

	it("searches the locale's index, falling back to the channel language", async () => {
		calls.length = 0;
		await provider.load({ ...query, locale: "ja" });
		expect(calls.at(-1)?.collection).toBe("en_products");
	});

	it("sends the settings' filters in order and renders each by its display", async () => {
		calls.length = 0;
		const result = await provider.load(query);
		expect(productSearch()?.facet_by?.split(",")).toEqual([
			"categories.lvl0",
			"categories.lvl1",
			"categories.lvl2",
			"collections",
			"inStock",
			"price",
			"dates.release-date",
			"booleans.waterproof",
			"texts.color",
			"colors",
		]);
		expect(result?.facets.map(({ id, label, control }) => ({ id, label, control }))).toEqual([
			{ id: "categories", label: "Category", control: "tree" },
			{ id: "collections", label: "Collection", control: "chip" },
			{ id: "inStock", label: "In stock", control: "boolean" },
			{ id: "price", label: "Price", control: "range" },
			{ id: "dates.release-date", label: "Release Date", control: "range" },
			{ id: "booleans.waterproof", label: "Waterproof", control: "boolean" },
			{ id: "texts.color", label: "Color", control: "swatch" },
			{ id: "colors", label: "Colors", control: "chip" },
		]);
		const facet = (id: string) => result?.facets.find((f) => f.id === id);
		expect(facet("price")?.bounds).toEqual({ min: "9", max: "25" });
		expect(facet("dates.release-date")?.bounds).toEqual({ min: "2022-01-01", max: "2023-06-01" });
		expect(facet("booleans.waterproof")?.values.map((value) => value.value)).toEqual(["true", "false"]);
		expect(facet("texts.color")?.values).toMatchObject([
			{ value: "Navy", hex: "#000080" },
			{ value: "Plaid", image: "https://example.com/plaid.png" },
			{ value: "Teal" },
		]);
		expect(result?.items[0]?.colors).toEqual([
			{ name: "Navy", slug: "Navy", hex: "#000080" },
			{ name: "Plaid", slug: "Plaid", hex: "", image: "https://example.com/plaid.png" },
		]);
	});

	it("offers the settings' sorts it can name, and sends the chosen sort_by", async () => {
		calls.length = 0;
		const result = await provider.load({ ...query, sort: "price_desc" });
		expect(result?.sorts).toEqual(["relevance", "price_desc", "name"]);
		expect(productSearch()?.sort_by).toBe("price:desc");
		await provider.load(query);
		expect(productSearch()?.sort_by).toBe("inStock:desc,_text_match:desc");
	});

	it("filters a category by its full path, values, and ranges", async () => {
		calls.length = 0;
		const result = await provider.load({
			...query,
			surface: { kind: "category", slug: "t-shirts" },
			selections: {
				"booleans.waterproof": ["true"],
				inStock: ["true"],
				"dates.release-date": ["2022-03-01..2022-03-31"],
				nope: ["x"],
			},
			range: { price: { min: 0, max: 50 } },
		});
		expect(productSearch()?.filter_by).toBe(
			"categoryIds:=[`c-tshirts`] && booleans.waterproof:=[true] && inStock:=[true] && dates.release-date:>=1646092800 && dates.release-date:<=1648771199 && price:>=0 && price:<=5000",
		);
		expect(result?.items[0]).toMatchObject({
			href: "/en/default-channel/products/product-0",
			price: 10.99,
			references: [{ name: "CozyNest", href: "/en/default-channel/pages/cozynest" }],
		});
	});

	it("takes range bounds from a search without the ranges, so a range can be widened", async () => {
		calls.length = 0;
		const result = await provider.load({ ...query, selections: { price: ["19.99..30"] } });
		expect(productSearch()?.filter_by).toBe("price:>=1999 && price:<=3000");
		expect(helperSearch()?.filter_by).toBeUndefined();
		expect(helperSearch()?.facet_by).toBe("price,dates.release-date");
		expect(result?.facets.find((facet) => facet.id === "price")?.bounds).toEqual({ min: "9", max: "25" });
	});

	it("draws swatch values from the settings in one search; a value without a swatch is plain text", async () => {
		calls.length = 0;
		const result = await provider.load({ ...query, page: { mode: "offset", number: 2 } });
		expect(calls).toHaveLength(1);
		expect(result?.items.some((item) => item.colors)).toBe(false);
		const values = result?.facets.find((facet) => facet.id === "texts.color")?.values;
		expect(values?.[0]?.hex).toBe("#000080");
		expect(values?.[2]).not.toHaveProperty("hex");
		expect(values?.[2]).not.toHaveProperty("image");
	});

	it("pins a category page's category: a chip that leaves for all products, not a filter", async () => {
		const result = await provider.load({ ...query, surface: { kind: "category", slug: "t-shirts" } });
		const tree = result?.facets.find((facet) => facet.id === "categories");
		expect(tree?.pinned).toEqual({
			value: "Apparel > Shirts > T-shirts",
			href: "/en/default-channel/products",
		});
		expect(tree?.values.some((value) => value.selected)).toBe(false);
		expect(result?.facets.filter((facet) => facet.pinned)).toHaveLength(1);
	});

	it("lists a collection in the merchant's order, or the shopper's sort, inside the collection", async () => {
		calls.length = 0;
		const surface = { kind: "collection", slug: "summer-picks" } as const;
		const result = await provider.load({ ...query, surface, selections: { inStock: ["true"] } });
		expect(productSearch()?.filter_by).toBe("collectionIds:=[`c-summer==`] && inStock:=[true]");
		expect(productSearch()?.sort_by).toBe("collectionPositions.c-summer==:asc");
		expect(result?.sorts).toEqual(["price_desc", "name"]);
		// The page's collection is a chip that leaves for all products, not a filter
		expect(result?.facets.find((facet) => facet.id === "collections")?.pinned).toEqual({
			value: "Summer Picks",
			href: "/en/default-channel/products",
		});

		await provider.load({ ...query, surface, sort: "price_desc" });
		expect(productSearch()?.filter_by).toBe("collectionIds:=[`c-summer==`]");
		expect(productSearch()?.sort_by).toBe("price:desc");
	});

	it("shows an empty collection as empty and an unknown one as not found", async () => {
		const empty = await provider.load({ ...query, surface: { kind: "collection", slug: "empty" } });
		expect(empty?.items).toEqual([]);
		expect(empty?.total).toEqual({ value: 0, exact: true });
		expect(await provider.load({ ...query, surface: { kind: "collection", slug: "nope" } })).toBeNull();
	});

	it("names a 401 from the engine as a wrong index, and shows a rejected query as empty", async () => {
		const failingWith = (httpStatus: number) =>
			createSaleorSearchListingProvider({
				settings: async () => SETTINGS,
				categories: async () => CATEGORIES,
				client: async () =>
					({
						collections: () => ({
							documents: () => ({
								search: async () => {
									throw Object.assign(new Error(`HTTP ${httpStatus}`), { httpStatus });
								},
							}),
						}),
					}) as unknown as Client,
			});
		await expect(failingWith(401).load(query)).rejects.toThrow(/unknown index \(en_products\)/);
		const rejected = await failingWith(400).load(query);
		expect(rejected?.items).toEqual([]);
		expect(rejected?.total).toEqual({ value: 0, exact: true });
	});

	it("serves all products without a query-only sort", async () => {
		calls.length = 0;
		const result = await provider.load({ ...query, surface: { kind: "all" } });
		expect(productSearch()?.filter_by).toBeUndefined();
		expect(result?.sorts).toEqual(["price_desc", "name"]);
	});
});
