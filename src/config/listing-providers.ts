import { fixtureListingProvider } from "@/lib/listing/providers/fixture";
import { saleorListingProvider } from "@/lib/listing/providers/saleor";
import { saleorSearchListingProvider } from "@/lib/listing/providers/saleor-search";
import type { ListingProvider } from "@/lib/listing/provider";
import type { ListingSurfaceKind } from "@/lib/storefront/contract/listing";

/**
 * Fork-owned provider map. One provider per surface: categories can stay on
 * Saleor while search uses another backend.
 *
 * `LISTING_PROVIDER_<SURFACE>` overrides a single surface at runtime
 * (`LISTING_PROVIDER_SEARCH=fixture`). Bracket access so Next does not inline it.
 */
export const LISTING_PROVIDER_REGISTRY = {
	saleor: saleorListingProvider,
	fixture: fixtureListingProvider,
	"saleor-search": saleorSearchListingProvider,
} as const satisfies Record<string, ListingProvider>;

export const LISTING_PROVIDERS = {
	all: "saleor-search",
	category: "saleor-search",
	collection: "saleor-search",
	search: "saleor-search",
} as const satisfies Record<ListingSurfaceKind, keyof typeof LISTING_PROVIDER_REGISTRY>;
