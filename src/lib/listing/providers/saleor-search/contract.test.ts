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
	minPrice: 10 + index,
	maxPrice: 10 + index,
	currency: "USD",
	media: [{ type: "IMAGE", url: `https://example.com/${index}.png` }],
	references:
		index === 0
			? {
					brand: [{ entity: "Page", id: "UGFnZTo2", name: "CozyNest", slug: "cozynest" }],
					variant: [{ entity: "ProductVariant", id: "UHJvZHVjdFZhcmlhbnQ6MQ==", name: "M" }],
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
			languages: {
				en: {
					indexes: { products: "en_products", categories: "en_categories" },
					products: {
						query_by: "productName",
						group_by: "productId",
						facets: [
							{ field: "categories.lvl0", label: "Category", display: "hierarchy" },
							{ field: "inStock", label: "In stock", display: "boolean" },
							{ field: "price", label: "Price", display: "range" },
							{ field: "attributes.release-date", label: "Release Date", display: "range" },
							{ field: "attributes.waterproof", label: "Waterproof", display: "boolean" },
							{ field: "attributes.color", label: "Color", display: "swatch" },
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
	{ field_name: "attributes.color", counts: [{ value: "Navy", count: 4 }] },
	{ field_name: "colors", counts: [{ value: "blue", count: 4 }] },
	{ field_name: "price", counts: [{ value: "10", count: 1 }], stats: { min: 9.99, max: 24.5 } },
	{
		field_name: "attributes.release-date",
		counts: [
			{ value: "2023-06-01", count: 2 },
			{ value: "2022-01-01", count: 4 },
			{ value: "2022-06-15", count: 1 },
		],
	},
	{
		field_name: "attributes.waterproof",
		counts: [
			{ value: "Waterproof: Yes", count: 3 },
			{ value: "Waterproof: No", count: 2 },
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

/** Stub engine: category `missing` is absent, everything else pages through CATALOG. */
function stubClient(): Client {
	return {
		collections: (collection: string) => ({
			documents: () => ({
				search: async (params: Params) => {
					calls.push({ collection, params });
					if (collection.endsWith("_categories")) {
						const category = (slug: string, categoryName: string, path: string[]) => ({
							slug,
							categoryName,
							level: path.length,
							path,
						});
						const documents = [
							category("t-shirts", "T-shirts", ["Apparel", "Shirts"]),
							category("apparel", "Apparel", []),
							category("shirts", "Shirts", ["Apparel"]),
							category("polo-shirts-2", "Polo shirts", ["Apparel", "Shirts"]),
						];
						return { found: documents.length, hits: documents.map((document) => ({ document })) };
					}
					const perPage = params.per_page ?? 10;
					const start = ((params.page ?? 1) - 1) * perPage;
					const requested = new Set(params.facet_by?.split(","));
					return {
						found: CATALOG.length,
						grouped_hits: CATALOG.slice(start, start + perPage).map((document) => ({
							group_key: [document.productId],
							hits: [{ document }],
						})),
						facet_counts: FACET_COUNTS.filter((count) => requested.has(count.field_name)),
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
});

const query: ListingQuery = {
	surface: { kind: "search", text: "tee" },
	channel: "default-channel",
	locale: "en",
	selections: {},
	page: { mode: "offset", number: 1 },
	pageSize: 12,
};

const productSearch = () => calls.filter((call) => call.collection === "en_products").at(-1)?.params;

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
			"categories.lvl3",
			"categories.lvl4",
			"inStock",
			"price",
			"attributes.release-date",
			"attributes.waterproof",
			"attributes.color",
			"colors",
		]);
		expect(result?.facets.map(({ id, label, control }) => ({ id, label, control }))).toEqual([
			{ id: "categories", label: "Category", control: "tree" },
			{ id: "inStock", label: "In stock", control: "boolean" },
			{ id: "price", label: "Price", control: "range" },
			{ id: "attributes.release-date", label: "Release Date", control: "range" },
			{ id: "attributes.waterproof", label: "Waterproof", control: "boolean" },
			{ id: "attributes.color", label: "Color", control: "swatch" },
			{ id: "colors", label: "Colors", control: "chip" },
		]);
		const facet = (id: string) => result?.facets.find((f) => f.id === id);
		expect(facet("price")?.bounds).toEqual({ min: "9", max: "25" });
		expect(facet("attributes.release-date")?.bounds).toEqual({ min: "2022-01-01", max: "2023-06-01" });
		expect(facet("attributes.waterproof")?.values.map((value) => value.label)).toEqual(["Yes", "No"]);
		expect(facet("attributes.color")?.values[0]).toMatchObject({ value: "Navy", hex: expect.any(String) });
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
				"attributes.waterproof": ["Waterproof: Yes"],
				inStock: ["true"],
				"attributes.release-date": ["2022-03-01.."],
				nope: ["x"],
			},
			range: { price: { min: 0, max: 50 } },
		});
		expect(productSearch()?.filter_by).toBe(
			"categories.lvl2:=`Apparel > Shirts > T-shirts` && attributes.waterproof:=[`Waterproof: Yes`] && inStock:=[true] && price:>=0 && price:<=50 && attributes.release-date:=[`2023-06-01`,`2022-06-15`]",
		);
		expect(result?.items[0]).toMatchObject({
			href: "/en/default-channel/products/product-0",
			price: 10,
			references: [{ name: "CozyNest", href: "/en/default-channel/pages/cozynest" }],
		});
	});

	it("links every node of a category page's tree to its category page, the page itself current", async () => {
		const result = await provider.load({ ...query, surface: { kind: "category", slug: "t-shirts" } });
		const tree = result?.facets[0];
		expect(tree?.values.map(({ value, selected, href }) => ({ value, selected, href }))).toEqual([
			{ value: "Apparel", selected: false, href: "/en/default-channel/categories/apparel" },
			{ value: "Apparel > Shirts", selected: false, href: "/en/default-channel/categories/shirts" },
			{
				value: "Apparel > Shirts > T-shirts",
				selected: true,
				href: "/en/default-channel/categories/t-shirts",
			},
			{
				value: "Apparel > Shirts > Polo shirts",
				selected: false,
				href: "/en/default-channel/categories/polo-shirts-2",
			},
		]);
	});

	it("serves all products without a query-only sort", async () => {
		calls.length = 0;
		const result = await provider.load({ ...query, surface: { kind: "all" } });
		expect(productSearch()?.filter_by).toBeUndefined();
		expect(result?.sorts).toEqual(["price_desc", "name"]);
	});
});
