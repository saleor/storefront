import { describe, expect, it } from "vitest";
import {
	applyListingSearchParams,
	isCanonicalListingView,
	listingTotalKey,
	listingViewFromSearchParams,
	parseKnownTotal,
} from "./listing-query";

describe("isCanonicalListingView", () => {
	it("admits an empty query — the HTML the listing page already rendered", () => {
		expect(isCanonicalListingView({})).toBe(true);
	});

	it("rejects sort, cursor, and filters — those are not in the cached page HTML", () => {
		expect(isCanonicalListingView({ sort: "price_asc" })).toBe(false);
		expect(isCanonicalListingView({ cursor: "WyIxIl0=" })).toBe(false);
		expect(isCanonicalListingView({ colors: "blue" })).toBe(false);
		expect(isCanonicalListingView({ categories: "shoes" })).toBe(false);
	});

	it("treats empty strings as absent", () => {
		expect(isCanonicalListingView({ sort: "", colors: "" })).toBe(true);
	});
});

describe("listingViewFromSearchParams", () => {
	it("reads the listing keys and ignores others", () => {
		const params = new URLSearchParams("colors=blue&utm_source=x&sort=newest");
		expect(listingViewFromSearchParams(params)).toEqual({
			cursor: undefined,
			direction: undefined,
			sort: "newest",
			price: undefined,
			colors: "blue",
			sizes: undefined,
			categories: undefined,
			query: undefined,
			page: undefined,
		});
	});
});

describe("applyListingSearchParams", () => {
	it("writes identity and view keys", () => {
		const target = new URLSearchParams();
		applyListingSearchParams(target, {
			surface: "category",
			locale: "en",
			channel: "default-channel",
			slug: "shoes",
			view: { colors: "blue" },
		});
		expect(target.get("surface")).toBe("category");
		expect(target.get("slug")).toBe("shoes");
		expect(target.get("colors")).toBe("blue");
		expect(target.get("sort")).toBeNull();
	});
});

describe("listingTotalKey", () => {
	it("ignores sort and paging, which do not change the total", () => {
		const base = listingTotalKey({ colors: "blue" });
		expect(listingTotalKey({ colors: "blue", sort: "price_asc" })).toBe(base);
		expect(listingTotalKey({ colors: "blue", cursor: "WyIxIl0=", direction: "prev" })).toBe(base);
		expect(listingTotalKey({ colors: "blue", page: "3" })).toBe(base);
	});

	it("changes with filters and search text", () => {
		const base = listingTotalKey({ colors: "blue" });
		expect(listingTotalKey({ colors: "red" })).not.toBe(base);
		expect(listingTotalKey({ colors: "blue", sizes: "m" })).not.toBe(base);
		expect(listingTotalKey({ colors: "blue", query: "tee" })).not.toBe(base);
		expect(listingTotalKey({})).toBe("");
	});
});

describe("parseKnownTotal", () => {
	it("accepts a non-negative integer", () => {
		expect(parseKnownTotal("0")).toBe(0);
		expect(parseKnownTotal("1234")).toBe(1234);
	});

	it("ignores anything else, so the server counts", () => {
		for (const raw of [null, "", "-1", "1.5", "12abc", "1e3", "99999999999999999999"]) {
			expect(parseKnownTotal(raw)).toBeUndefined();
		}
	});
});
