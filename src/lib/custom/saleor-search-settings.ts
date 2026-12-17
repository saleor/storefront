import "server-only";

import { applyListingTtl } from "@/lib/saleor";
import { SALEOR_SEARCH_API_KEY, type SaleorSearchSettings } from "@/lib/saleor-search";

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
