"use client";

import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Pagination } from "@/ui/components/pagination";
import type { ListingPageInfo, ListingSurface } from "@/lib/catalog/listing-query";
import type { PlpFacetsPlacement } from "@/lib/storefront/templates";
import type { FacetView } from "@/lib/storefront/contract/listing";
import { cn } from "@/lib/utils";
import {
	type ActiveFilter,
	ActiveFilterChips,
	FilterBar,
	ResultsToolbar,
	type SortOption,
} from "./filter-bar";
import {
	extractCategoryOptions,
	extractColorOptions,
	extractSizeOptions,
	STATIC_PRICE_RANGES_WITH_COUNT,
} from "./filter-utils";
import { PlpEmptyFilterResults } from "./plp-empty-filter-results";
import type { ProductCardData } from "./product-card-data";
import { ProductGrid } from "./product-grid";
import { ProductsGridSkeleton } from "./products-grid-skeleton";
import { useListingQuery } from "./use-listing-query";
import { useProductFilters } from "./use-product-filters";

export type PlpListingClientProps = {
	surface: ListingSurface;
	locale: string;
	channel: string;
	slug?: string;
	products: ProductCardData[];
	pageInfo: ListingPageInfo;
	totalCount: number;
	enableCategoryFilter?: boolean;
	facetsPlacement?: PlpFacetsPlacement;
	initialViewKey?: string;
	providerId?: string;
	/**
	 * Sorts the active provider can apply. The first is the surface default: `relevance` when
	 * the provider declares it, else `featured`, which the bar always keeps.
	 */
	sorts?: readonly string[];
	/** Provider facets. Rendered only when they carry counts (a search engine); Saleor's are ignored. */
	facets?: FacetView[];
};

const BAR_SORTS = [
	"featured",
	"relevance",
	"newest",
	"price_asc",
	"price_desc",
	"bestselling",
	"name",
] as const satisfies readonly SortOption[];

function sortOptionsFor(sorts?: readonly string[]): readonly SortOption[] | undefined {
	if (!sorts) return undefined;
	const allowed = new Set(sorts);
	const fallback = allowed.has("relevance") ? "relevance" : "featured";
	return BAR_SORTS.filter((option) => option === fallback || allowed.has(option));
}

/** The facets a category or collection page fixes, as chips that leave for all products with the other filters. */
function pinnedFilters(facets: readonly FacetView[], searchParams: URLSearchParams): ActiveFilter[] {
	const kept = new URLSearchParams(searchParams);
	for (const key of ["cursor", "direction", "page"]) kept.delete(key);
	const query = kept.toString();
	return facets.flatMap((facet) =>
		facet.pinned
			? [
					{
						key: `f.${facet.id}` as const,
						label: facet.label ?? facet.id,
						value: facet.pinned.value,
						href: query ? `${facet.pinned.href}?${query}` : facet.pinned.href,
					},
				]
			: [],
	);
}

function hasFacetCounts(facets: readonly FacetView[]): boolean {
	return facets.some((facet) => facet.values.some((value) => value.count !== undefined));
}

function PaginationSkeleton() {
	return (
		<nav className="flex items-center justify-center gap-x-4 px-4 pt-12">
			<span className="h-10 w-24 animate-pulse rounded-md bg-muted" />
			<span className="h-10 w-24 animate-pulse rounded-md bg-muted" />
		</nav>
	);
}

/** Facets above the grid (`bar`) or in a sticky left column at `lg` (`sidebar`). */
function PlpListingFrame({
	sidebar,
	filterBar,
	toolbar,
	chips,
	className,
	children,
}: {
	sidebar: boolean;
	filterBar: ReactNode;
	toolbar: ReactNode;
	/** Active-filter chips, one row above both columns in the sidebar layout at `lg`. */
	chips?: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	const frame = (
		<div className={cn(sidebar && "container-content lg:flex lg:items-start lg:gap-10")}>
			<div
				className={cn(
					sidebar &&
						"lg:sticky lg:top-24 lg:mb-8 lg:max-h-[calc(100vh-9rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:py-8",
				)}
			>
				{filterBar}
			</div>
			<div className={cn("w-full", className)}>
				<div className={cn(!sidebar && "container-content", "py-8")}>
					{sidebar && <div className="mb-6 hidden justify-end lg:flex">{toolbar}</div>}
					{children}
				</div>
			</div>
		</div>
	);
	if (!sidebar || !chips) return frame;
	return (
		<>
			<div className="container-content hidden pt-8 lg:block">{chips}</div>
			{frame}
		</>
	);
}

/**
 * Prerender / `useSearchParams` bailout: real first-page grid, no URL hooks.
 * Keeps canonical listing HTML on the CDN instead of a pulse skeleton.
 */
function PlpListingStatic({
	products,
	totalCount,
	enableCategoryFilter,
	sortOptions,
	facets = [],
	facetsPlacement = "bar",
}: {
	products: ProductCardData[];
	totalCount: number;
	enableCategoryFilter: boolean;
	sortOptions?: readonly SortOption[];
	facets?: FacetView[];
	facetsPlacement?: PlpFacetsPlacement;
}) {
	const engineFacets = hasFacetCounts(facets);
	const sortValue = sortOptions?.[0] ?? "featured";
	return (
		<PlpListingFrame
			sidebar={facetsPlacement === "sidebar"}
			toolbar={
				<ResultsToolbar
					resultCount={totalCount}
					sortValue={sortValue}
					sortOptions={sortOptions}
					onSortChange={() => undefined}
				/>
			}
			filterBar={
				<FilterBar
					placement={facetsPlacement}
					resultCount={totalCount}
					sortValue={sortValue}
					sortOptions={sortOptions}
					onSortChange={() => undefined}
					categoryOptions={
						enableCategoryFilter && !engineFacets ? extractCategoryOptions(products) : undefined
					}
					colorOptions={engineFacets ? [] : extractColorOptions(products, [])}
					sizeOptions={engineFacets ? [] : extractSizeOptions(products, [])}
					priceRanges={engineFacets ? [] : STATIC_PRICE_RANGES_WITH_COUNT}
					facets={engineFacets ? facets : undefined}
					onFacetToggle={engineFacets ? () => undefined : undefined}
				/>
			}
		>
			{products.length === 0 ? (
				<PlpEmptyFilterResults onClear={() => undefined} />
			) : (
				<ProductGrid products={products} />
			)}
		</PlpListingFrame>
	);
}

function PlpListingInteractive({
	surface,
	locale,
	channel,
	slug,
	products,
	pageInfo,
	totalCount,
	enableCategoryFilter,
	facetsPlacement = "bar",
	initialViewKey,
	providerId,
	sorts,
	facets,
}: PlpListingClientProps & { enableCategoryFilter: boolean }) {
	const sortOptions = sortOptionsFor(sorts);
	const defaultSort = sortOptions?.[0] ?? "featured";
	const listing = useListingQuery({
		surface,
		locale,
		channel,
		slug,
		initialProducts: products,
		initialPageInfo: pageInfo,
		initialTotalCount: totalCount,
		initialFacets: facets,
		initialViewKey,
		providerId,
	});
	const engineFacets = hasFacetCounts(listing.facets);

	const {
		filteredProducts,
		categoryOptions,
		colorOptions,
		sizeOptions,
		priceRanges,
		selectedCategories,
		selectedColors,
		selectedSizes,
		selectedPriceRange,
		selectedFacets,
		sortValue: urlSortValue,
		activeFilters,
		resultCount: filterResultCount,
		isPending,
		handleCategoryToggle,
		handleColorToggle,
		handleSizeToggle,
		handlePriceRangeChange,
		handleSortChange,
		handleFacetToggle,
		handleFacetSelect,
		handleRemoveFilter,
		handleClearFilters,
	} = useProductFilters({
		products: listing.pending ? products : listing.products,
		resolvedCategories: listing.resolvedCategories,
		enableCategoryFilter,
		totalCount: listing.pending ? totalCount : listing.totalCount,
	});

	const searchParams = useSearchParams();
	const chips = [...(engineFacets ? pinnedFilters(listing.facets, searchParams) : []), ...activeFilters];
	const resultCount = listing.pending ? filterResultCount : listing.totalCount;
	// No `?sort=` means the surface default, which is `relevance` on a search engine.
	const sortValue = urlSortValue === "featured" ? defaultSort : urlSortValue;
	const onSortChange = (value: SortOption) => handleSortChange(value === defaultSort ? "featured" : value);

	return (
		<PlpListingFrame
			sidebar={facetsPlacement === "sidebar"}
			className={cn("transition-opacity", (isPending || listing.pending) && "opacity-60")}
			chips={
				chips.length > 0 && (
					<ActiveFilterChips
						activeFilters={chips}
						facets={engineFacets ? listing.facets : undefined}
						onRemoveFilter={handleRemoveFilter}
						onClearFilters={handleClearFilters}
						className="flex-wrap"
					/>
				)
			}
			toolbar={
				<ResultsToolbar
					resultCount={resultCount}
					sortValue={sortValue}
					sortOptions={sortOptions}
					onSortChange={onSortChange}
				/>
			}
			filterBar={
				<FilterBar
					placement={facetsPlacement}
					resultCount={resultCount}
					sortValue={sortValue}
					sortOptions={sortOptions}
					onSortChange={onSortChange}
					categoryOptions={enableCategoryFilter && !engineFacets ? categoryOptions : undefined}
					colorOptions={engineFacets ? [] : colorOptions}
					sizeOptions={engineFacets ? [] : sizeOptions}
					priceRanges={engineFacets ? [] : priceRanges}
					selectedCategories={selectedCategories}
					selectedColors={selectedColors}
					selectedSizes={selectedSizes}
					selectedPriceRange={selectedPriceRange}
					onCategoryToggle={enableCategoryFilter ? handleCategoryToggle : undefined}
					onColorToggle={handleColorToggle}
					onSizeToggle={handleSizeToggle}
					onPriceRangeChange={handlePriceRangeChange}
					activeFilters={chips}
					onRemoveFilter={handleRemoveFilter}
					onClearFilters={handleClearFilters}
					facets={engineFacets ? listing.facets : undefined}
					selectedFacets={selectedFacets}
					onFacetToggle={engineFacets ? handleFacetToggle : undefined}
					onFacetSelect={engineFacets ? handleFacetSelect : undefined}
				/>
			}
		>
			{listing.pending ? (
				<ProductsGridSkeleton className="px-0 py-0" />
			) : listing.error || filteredProducts.length === 0 ? (
				<PlpEmptyFilterResults onClear={handleClearFilters} />
			) : (
				<ProductGrid products={filteredProducts} />
			)}
			{listing.pending ? null : (
				<Suspense fallback={<PaginationSkeleton />}>
					<Pagination pageInfo={listing.pageInfo} />
				</Suspense>
			)}
		</PlpListingFrame>
	);
}

export function PlpListingClient({ enableCategoryFilter = false, ...props }: PlpListingClientProps) {
	return (
		<Suspense
			fallback={
				<PlpListingStatic
					products={props.products}
					totalCount={props.totalCount}
					enableCategoryFilter={enableCategoryFilter}
					sortOptions={sortOptionsFor(props.sorts)}
					facets={props.facets}
					facetsPlacement={props.facetsPlacement}
				/>
			}
		>
			<PlpListingInteractive {...props} enableCategoryFilter={enableCategoryFilter} />
		</Suspense>
	);
}
