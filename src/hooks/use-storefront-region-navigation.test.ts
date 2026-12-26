import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStorefrontRegionNavigation } from "./use-storefront-region-navigation";

const push = vi.fn();
let query = "";
let pairedChannel: string | null = null;

vi.mock("next/navigation", () => ({
	useParams: () => ({ locale: "en", channel: "japan" }),
	usePathname: () => "/en/japan/products",
	useRouter: () => ({ push }),
	useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/lib/catalog/catalog-identity-bridge", () => ({ useCatalogIdentity: () => null }));
vi.mock("@/lib/cart-channel-cookie", () => ({ hasCartCookieForChannel: () => false }));
vi.mock("@/lib/browse-locale", () => ({ writeBrowseLocaleCookieClient: () => undefined }));
vi.mock("@/config/locale", () => ({
	isLocaleSlug: (slug: string) => ["en", "pl"].includes(slug),
	isStorefrontLocaleSlug: (slug: string) => ["en", "pl"].includes(slug),
}));
vi.mock("@/config/locale-channel", () => ({
	getPairedChannelForLocale: (_locale: string, channel: string) => pairedChannel ?? channel,
}));

describe("useStorefrontRegionNavigation", () => {
	beforeEach(() => {
		push.mockClear();
		pairedChannel = null;
		query = "sort=price_asc&colors=gray&cursor=WyIxODAwIl0%3D&direction=next";
	});

	it("starts another market from its first page and keeps the sort and filters", () => {
		useStorefrontRegionNavigation().navigateToChannel("default");
		expect(push).toHaveBeenCalledWith("/en/default/products?sort=price_asc&colors=gray");
	});

	it("resets numbered pages too", () => {
		query = "q=mug&page=3";
		useStorefrontRegionNavigation().navigateToChannel("default");
		expect(push).toHaveBeenCalledWith("/en/default/products?q=mug");
	});

	it("resets the page when a language brings its own market", () => {
		pairedChannel = "poland";
		useStorefrontRegionNavigation().navigateToLocale("pl");
		expect(push).toHaveBeenCalledWith("/pl/poland/products?sort=price_asc&colors=gray");
	});

	it("stays on the same page when only the language changes", () => {
		useStorefrontRegionNavigation().navigateToLocale("pl");
		expect(push).toHaveBeenCalledWith(`/pl/japan/products?${query}`);
	});
});
