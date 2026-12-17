import "server-only";

import { applyListingTtl } from "@/lib/saleor";
import {
	SALEOR_SEARCH_API_KEY,
	saleorSearchClient,
	type CategoryDoc,
	type SaleorSearchSettings,
} from "@/lib/saleor-search";

// Indexes, searched fields, filters and sort orders of every channel and language
const SETTINGS_URL = "https://purely-saved-basilisk.ngrok-free.app/api/storefront/v1/settings";

/**
 * The store's search settings. Cached with the search-engine listing TTL (revalidated within
 * 2 minutes), so changes the merchant makes in the Dashboard reach the storefront well within 5.
 */
export async function getSaleorSearchSettings(): Promise<SaleorSearchSettings> {
	"use cache";
	applyListingTtl();
	const response = await fetch(`${SETTINGS_URL}?key=${encodeURIComponent(SALEOR_SEARCH_API_KEY)}`);
	if (!response.ok) throw new Error(`Saleor Search settings: HTTP ${response.status}`);
	return (await response.json()) as SaleorSearchSettings;
}

/**
 * Every category of a categories index: the tree's depth and links, and a category page's id.
 * `slug` is not filterable in the index, so the list is read whole (100 a page) and cached.
 */
export async function getSaleorSearchCategories(searchHost: string, index: string): Promise<CategoryDoc[]> {
	"use cache";
	applyListingTtl();
	const documents = saleorSearchClient(searchHost).collections<CategoryDoc>(index).documents();
	const categories: CategoryDoc[] = [];
	for (let page = 1; ; page++) {
		const result = await documents.search({ q: "*", query_by: "categoryName", per_page: 100, page });
		categories.push(...(result.hits ?? []).map((hit) => hit.document));
		if (page * 100 >= result.found) return categories;
	}
}
