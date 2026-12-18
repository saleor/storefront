import "server-only";

import { applyListingTtl } from "@/lib/saleor";
import {
	SALEOR_SEARCH_API_KEY,
	saleorSearchClient,
	searchOrExplain,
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
	// A failure throws, and a thrown error is not cached: the next request asks again
	if (response.status === 401) {
		throw new Error("Saleor Search: SALEOR_SEARCH_API_KEY is not a valid key (configuration error)");
	}
	if (response.status === 503) {
		const retryAfter = response.headers.get("Retry-After");
		throw new Error(
			`Saleor Search: settings not built yet${retryAfter ? `, retry after ${retryAfter}s` : ""}`,
		);
	}
	if (!response.ok) throw new Error(`Saleor Search: settings unavailable, HTTP ${response.status}`);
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
		const result = await searchOrExplain(index, () =>
			documents.search({ q: "*", query_by: "categoryName", per_page: 100, page }),
		);
		categories.push(...(result.hits ?? []).map((hit) => hit.document));
		if (page * 100 >= result.found) return categories;
	}
}
