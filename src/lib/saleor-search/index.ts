/**
 * Saleor Search: the catalog served through a Typesense-compatible API.
 *
 * Client-safe. Indexes, searched fields, filters and sort orders come from the store's
 * settings (`./settings`, read on the server), never from this code. The key can only
 * search this store's indexes, so the header search box queries the engine from the browser.
 */
import { Client } from "typesense";
import type { DocumentSchema, SearchParams } from "typesense";

/** How to render a filter; one this storefront does not know renders as `list`. */
export type SearchFacet = {
	field: string;
	label: string;
	display: "list" | "swatch" | "range" | "boolean" | "hierarchy" | (string & {});
	/** `range` only: a `date` field holds Unix seconds, a `money` field minor units. */
	valueType?: "number" | "date" | "money" | (string & {});
	/** `swatch` only: each value's dot. A value missing here shows as plain text. */
	swatches?: Record<string, Omit<Swatch, "name">>;
};

export type SearchSort = { id: string; label: string; sort_by: string };

type ContentType = "categories" | "pages" | "collections";

/** An attribute's label and where its value sits in a document; the list is in display order. */
export type SearchAttribute = { slug: string; label: string; field: string };

export type ContentSettings = SearchParams<DocumentSchema> & {
	facets?: SearchFacet[];
	attributes?: SearchAttribute[];
};

/** One channel's indexes and search parameters in one language. */
export type LanguageSettings = {
	indexes: { products: string } & Partial<Record<ContentType, string>>;
	products: SearchParams<ProductDoc> & {
		/** Newer than the client's types. */
		synonym_prefix?: boolean;
		facets: SearchFacet[];
		sorts: SearchSort[];
		attributes?: SearchAttribute[];
	};
} & Partial<Record<ContentType, ContentSettings>>;

export type SaleorSearchSettings = {
	version: number;
	updatedAt: string;
	searchHost: string;
	channels: Record<string, ChannelSettings>;
};

export type ChannelSettings = {
	defaultLanguage: string;
	currency: string;
	/** The currency's decimal places: prices are integer minor units. */
	fractionDigits: number;
	languages: Record<string, LanguageSettings>;
};

/** Prices are integer minor units: 199 with 2 fraction digits is 1.99. */
export function fromMinorUnits(minor: number, fractionDigits: number): number {
	return minor / 10 ** fractionDigits;
}

export function toMinorUnits(value: number, fractionDigits: number): number {
	return Math.round(value * 10 ** fractionDigits);
}

/** A product's price range as the storefront shows it, in the currency's units. */
export function productPrices(product: ProductDoc, channelFractionDigits: number) {
	const digits = product.fractionDigits ?? channelFractionDigits;
	const min = product.minPrice ?? product.price;
	const max = product.maxPrice;
	return {
		price: min == null ? undefined : fromMinorUnits(min, digits),
		priceStop: max == null || max === min ? undefined : fromMinorUnits(max, digits),
	};
}

export type ReferenceDoc = {
	name: string;
	entity: "Product" | "ProductVariant" | "Page" | "Category" | "Collection" | (string & {});
	id: string;
	slug?: string;
};

/**
 * Typed attribute values by attribute slug. A document leaves out a field with no value (never
 * `""`, `[]` or `{}`), at every level; `false` and `0` are values.
 */
type AttributeFields = {
	texts?: Record<string, string[]>;
	booleans?: Record<string, boolean>;
	numbers?: Record<string, number>;
	/** Unix seconds. */
	dates?: Record<string, number>;
	references?: Record<string, ReferenceDoc[]>;
};

/** A product variant, as the products index stores it. A field with no value is absent. */
export type ProductDoc = DocumentSchema &
	AttributeFields & {
		id: string;
		productId: string;
		productName: string;
		variantName?: string;
		slug: string;
		description?: string;
		/** Prices are integer minor units of `currency`; see `fromMinorUnits`. */
		price?: number;
		minPrice?: number;
		maxPrice?: number;
		currency?: string;
		fractionDigits?: number;
		inStock: boolean;
		variantsCount?: number;
		media?: Array<{ type?: string; url?: string }>;
		metadata?: Record<string, string>;
		/** Swatches per swatch attribute slug: a dot from `hex`, or `image`; either or both. */
		swatches?: Record<string, Swatch[]>;
		/** Unix seconds. */
		createdAt: number;
		/** The product's category and all its parents, for scoping a category page to its subtree. */
		categoryIds?: string[];
		/** Published collections the product is in; `collections` holds their translated names. */
		collectionIds?: string[];
		collections?: string[];
		/** The product's place in each of its collections, from 0, in the merchant's order. */
		collectionPositions?: Record<string, number>;
	};

export type Swatch = { name: string; hex?: string; image?: string };

export type CategoryDoc = DocumentSchema & {
	/** Saleor category id; product documents list it in `categoryIds`. */
	id: string;
	categoryName: string;
	slug: string;
	description?: string;
	level?: number;
	/** Parent names, top first; absent on a top-level category. */
	path?: string[];
	/** The same parents as `path`. */
	ancestors?: Array<{ id: string; slug: string }>;
};

export type PageDoc = DocumentSchema &
	AttributeFields & { id: string; title: string; slug: string; content?: string };

export type CollectionDoc = DocumentSchema & {
	/** Saleor collection id; product documents list it in `collectionIds`. */
	id: string;
	collectionName: string;
	slug: string;
	description?: string;
	seoTitle?: string;
	seoDescription?: string;
	backgroundImage?: { url: string; alt?: string };
};

/** What the browser search box needs: no filters or sort orders, those belong to listings. */
export type SearchBoxConfig = { searchHost: string; language: LanguageSettings; fractionDigits: number };

export const SALEOR_SEARCH_API_KEY = process.env.NEXT_PUBLIC_SALEOR_SEARCH_API_KEY ?? "";

const clients = new Map<string, Client>();

/** One client per search host. Build it at request time: the client reads `Date.now()`. */
export function saleorSearchClient(searchHost: string): Client {
	const existing = clients.get(searchHost);
	if (existing) return existing;
	const url = new URL(searchHost);
	const protocol = url.protocol.replace(":", "");
	const client = new Client({
		nodes: [
			{
				host: url.hostname,
				port: Number(url.port) || (protocol === "https" ? 443 : 80),
				protocol,
				path: url.pathname.replace(/\/$/, ""),
			},
		],
		apiKey: SALEOR_SEARCH_API_KEY,
	});
	clients.set(searchHost, client);
	return client;
}

/**
 * The channel's settings in this locale; a locale without its own indexes uses the channel
 * language. `null` when the channel has nothing to search yet.
 */
export function languageSettings(
	settings: SaleorSearchSettings,
	channel: string,
	locale: string,
): LanguageSettings | null {
	const channelSettings = settings.channels[channel];
	if (!channelSettings) return null;
	return (
		channelSettings.languages[locale] ?? channelSettings.languages[channelSettings.defaultLanguage] ?? null
	);
}

/**
 * Runs a search and names what a 401 means. The settings already loaded with this key, so the
 * key is valid: the engine's "a valid x-typesense-api-key header must be sent" means the index.
 */
export async function searchOrExplain<T>(
	indexes: string | readonly string[],
	run: () => Promise<T>,
): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if ((error as { httpStatus?: number } | null)?.httpStatus === 401) {
			throw new Error(
				`Search: unknown index (${[indexes].flat().join(", ")}), or not this store's; use the index names from the settings`,
				{ cause: error },
			);
		}
		throw error;
	}
}

/** Search box: products, categories, pages and collections matching the text, in one request. */
export async function searchEverything(client: Client, language: LanguageSettings, q: string) {
	// Display settings, not search parameters
	const { facets: _facets, sorts: _sorts, attributes: _attributes, ...products } = language.products;
	// A type the store doesn't index in this channel is left out
	const types = (["categories", "pages", "collections"] as const).filter((type) => language.indexes[type]);
	const searches = [
		{ collection: language.indexes.products, ...products },
		...types.map((type) => {
			const { facets: _typeFacets, attributes: _typeAttributes, ...params } = language[type] ?? {};
			return { collection: language.indexes[type]!, ...params, per_page: 5 };
		}),
	];
	const { results } = await searchOrExplain(
		searches.map((search) => search.collection),
		() => client.multiSearch.perform<DocumentSchema[]>({ searches }, { q }),
	);
	const [productResults, ...others] = results;
	const documents = <T>(index: number) =>
		(others[index]?.hits ?? []).map((hit) => hit.document as unknown as T);
	const at = (type: ContentType) => types.indexOf(type as (typeof types)[number]);
	return {
		products: (productResults?.grouped_hits ?? []).flatMap((group) =>
			group.hits[0] ? [group.hits[0].document as ProductDoc] : [],
		),
		categories: at("categories") === -1 ? [] : documents<CategoryDoc>(at("categories")),
		pages: at("pages") === -1 ? [] : documents<PageDoc>(at("pages")),
		collections: at("collections") === -1 ? [] : documents<CollectionDoc>(at("collections")),
	};
}

/**
 * Backtick-quoted filter value. Typesense has no escape for a backtick inside one, so it is dropped.
 * Booleans stay bare: a bool field such as `inStock` rejects a quoted `true`.
 */
export function filterValue(value: string): string {
	if (value === "true" || value === "false") return value;
	return `\`${value.replaceAll("`", "")}\``;
}

/** Storefront path of a referenced or searched object; `null` when it has no page of its own. */
export function entityPath(entity: ReferenceDoc["entity"], slug: string | undefined): string | null {
	if (!slug) return null;
	const kind = { Product: "products", Page: "pages", Category: "categories", Collection: "collections" }[
		entity as string
	];
	return kind ? `/${kind}/${encodeURIComponent(slug)}` : null;
}
