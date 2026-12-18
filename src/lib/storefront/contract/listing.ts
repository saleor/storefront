/**
 * Backend-neutral listing contract.
 *
 * A category page and a search page return the same `ListingResult`. Which
 * backend fills it is chosen per surface (`src/config/listing-providers.ts`).
 * `count` is optional: Saleor does not aggregate facets, search engines do.
 * Templates render either way.
 */

export const SORT_IDS = [
	"featured",
	"relevance",
	"newest",
	"price_asc",
	"price_desc",
	"bestselling",
	"name",
] as const;

export type SortId = (typeof SORT_IDS)[number];

export type ListingSurfaceKind = "all" | "category" | "collection" | "search";

export type ListingSurface =
	| { kind: "all" }
	| { kind: "category"; slug: string }
	| { kind: "collection"; slug: string }
	| { kind: "search"; text: string };

/** Cursor page (Saleor) or offset page (search engines). */
export type ListingPageRequest =
	| { mode: "cursor"; cursor?: string; direction: "next" | "prev" }
	| { mode: "offset"; number: number };

export type ListingQuery = {
	surface: ListingSurface;
	channel: string;
	locale: string;
	/** Value facets. OR within a facet, AND across facets. */
	selections: Record<string, string[]>;
	range?: Partial<Record<string, { min?: number; max?: number }>>;
	/** Undefined means the surface default (featured, collection order, or relevance). */
	sort?: SortId;
	page: ListingPageRequest;
	pageSize: number;
};

/** Normalized product shape for listing cards. */
export interface ProductCardView {
	id: string;
	name: string;
	slug: string;
	brand?: string | null;
	price: number;
	/** Upper bound when variant prices differ; omit when same as `price`. */
	priceStop?: number | null;
	compareAtPrice?: number | null;
	/** Max discount on the displayed (start) price, when on sale. */
	discountPercent?: number | null;
	currency: string;
	/** BCP 47 locale for price formatting (from the route locale at build/render time). */
	localeBcp47?: string;
	image: string;
	/** Saleor rung `srcset`; absent means the card falls back to `next/image`. */
	imageSrcSet?: string;
	imageAlt?: string;
	hoverImage?: string | null;
	href: string;
	badge?: "Sale" | "New" | null;
	isBestseller?: boolean;
	/** Color dots + facet options; `slug` is the URL / Saleor value slug. */
	colors?: {
		name: string;
		slug: string;
		hex: string;
		/** Pattern swatch, drawn instead of `hex`. */ image?: string;
	}[];
	/** Size facet options; `slug` is the URL / Saleor value slug. */
	sizes?: { name: string; slug: string }[];
	/** Category for filtering */
	/** `path`: ancestor names, root first ("Apparel" for T-shirts). */
	category?: { id: string; name: string; slug: string; path?: string[] } | null;
	/** ISO date string for "newest" sorting */
	createdAt?: string | null;
	/** Whether this product has variants requiring selection (no quick add) */
	hasVariants?: boolean;
	/** Full variant count from Saleor (sample may be truncated at PLP_VARIANT_SAMPLE). */
	variantTotalCount?: number;
	/** How many variants were included in the card sample. */
	variantSampleSize?: number;
	/**
	 * True when variantTotalCount exceeds PDP_VARIANT_CAP — quick-add must not
	 * open a variant sheet; shoppers go to the PDP.
	 */
	isOverVariantCap?: boolean;
	/** Objects the product's reference attributes link to (a brand page, a related product). */
	references?: { name: string; href: string }[];
}

/** `boolean`: one value at a time (a yes/no toggle). `range`: a min and max, see `FacetView.bounds`. */
export type FacetControl = "swatch" | "chip" | "range" | "tree" | "boolean";

export type FacetValueView = {
	value: string;
	label: string;
	/** Present only when the provider declares `facetCounts`. */
	count?: number;
	selected: boolean;
	hex?: string;
	/** Swatch image (a pattern), drawn instead of `hex`. */
	image?: string;
	/**
	 * `tree` only. Selection field of this value when it is not the facet `id`
	 * (one field per tree level, e.g. `categories.lvl1`).
	 */
	field?: string;
	/** `tree` only. `value` of the parent node; absent on a root. */
	parent?: string;
};

export type FacetView = {
	id: string;
	labelKey: string;
	/** Title from the data (a translated attribute name). Wins over `labelKey`. */
	label?: string;
	control: FacetControl;
	values: FacetValueView[];
	/**
	 * `range` only. Lowest and highest value in the results; dates as `YYYY-MM-DD`.
	 * The selection is one value, `<min>..<max>`, either side optional.
	 */
	bounds?: { min: string; max: string };
	/**
	 * Fixed by the page to `value` (a category or collection page). Not offered as a filter:
	 * it shows as a chip, and removing that chip leaves for `href` (all products).
	 */
	pinned?: { value: string; href: string };
};

export type CursorPageInfo = {
	mode: "cursor";
	hasNextPage: boolean;
	hasPreviousPage: boolean;
	startCursor?: string | null;
	endCursor?: string | null;
};

export type OffsetPageInfo = {
	mode: "offset";
	number: number;
	hasNextPage: boolean;
	hasPreviousPage: boolean;
};

export type ListingResult = {
	items: ProductCardView[];
	facets: FacetView[];
	sorts: SortId[];
	page: CursorPageInfo | OffsetPageInfo;
	total: { value: number; exact: boolean };
	/** Category labels for selections that are not on this page of cards. */
	resolvedCategories?: Array<{ slug: string; id: string; name: string; path?: string[] }>;
};
