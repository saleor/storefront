"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/ui/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	DropdownMenuCheckboxItem,
	DropdownMenuSeparator,
	DropdownMenuLabel,
} from "@/ui/components/ui/dropdown-menu";
import { Badge } from "@/ui/components/ui/badge";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
	SheetCloseButton,
} from "@/ui/components/ui/sheet";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FacetValueView, FacetView } from "@/lib/storefront/contract/listing";
import { CategoryPath } from "./category-path";
import { FacetRange } from "./facet-range";
import { FacetTree } from "./facet-tree";
import { swatchStyle } from "./utils";

export type SortOption =
	| "featured"
	| "relevance"
	| "newest"
	| "price_asc"
	| "price_desc"
	| "bestselling"
	| "name";

const SORT_OPTIONS = [
	"featured",
	"newest",
	"price_asc",
	"price_desc",
	"bestselling",
] as const satisfies readonly SortOption[];

const FILTER_LABEL_KEYS = ["category", "color", "size", "price", "availability"] as const;

type FilterLabelKey = (typeof FILTER_LABEL_KEYS)[number];

function isFilterLabelKey(key: string): key is FilterLabelKey {
	return (FILTER_LABEL_KEYS as readonly string[]).includes(key);
}

export type { FilterLabelKey };

export interface FilterOption {
	/** Display label */
	name: string;
	/**
	 * URL / Saleor value slug. Falls back to `name` when omitted (legacy callers).
	 */
	value?: string;
	count: number;
	hex?: string; // For colors
}

export interface CategoryFilterOption {
	id: string;
	name: string;
	slug: string;
	count: number;
	/** Ancestor names, root first. */
	path?: readonly string[];
}

export interface ActiveFilter {
	/** A label key, or `f.<field>` for a provider facet value. */
	key: FilterLabelKey | `f.${string}`;
	label: string;
	/** Identity used when removing the chip (slug for color/size). */
	value: string;
	/** Pretty label shown in the chip; defaults to `value`. */
	displayValue?: string;
	/** Category ancestors, root first, shown before the value. */
	path?: readonly string[];
	/** Fixed by the page (a category or collection page): removing it navigates here. */
	href?: string;
}

function optionValue(option: FilterOption): string {
	return option.value ?? option.name;
}

interface FilterBarProps {
	resultCount: number;
	sortValue: SortOption;
	onSortChange: (value: SortOption) => void;
	/** Sorts this listing provider can apply. `featured` stays, it means the surface default. */
	sortOptions?: readonly SortOption[];
	activeFilters?: readonly ActiveFilter[];
	onRemoveFilter?: (key: string, value: string) => void;
	onClearFilters?: () => void;
	// Filter options
	categoryOptions?: readonly CategoryFilterOption[];
	colorOptions?: readonly FilterOption[];
	sizeOptions?: readonly FilterOption[];
	priceRanges?: readonly { label: string; value: string; count: number }[];
	// Selected filters
	selectedCategories?: readonly string[];
	selectedColors?: readonly string[];
	selectedSizes?: readonly string[];
	selectedPriceRange?: string | null;
	// Filter handlers
	onCategoryToggle?: (slug: string) => void;
	onColorToggle?: (color: string) => void;
	onSizeToggle?: (size: string) => void;
	onPriceRangeChange?: (range: string | null) => void;
	/** Provider facets with counts. When set, they replace the color, size, and category lists. */
	facets?: readonly FacetView[];
	selectedFacets?: Readonly<Record<string, readonly string[]>>;
	onFacetToggle?: (field: string, value: string) => void;
	/** Single selection of a `tree`, `boolean` or `range` facet; `null` clears it. */
	onFacetSelect?: (facetId: string, value: { field?: string; value: string } | null) => void;
	/**
	 * `sidebar`: at `lg` the filters render as a stacked list for a side column, and the
	 * caller renders `ResultsToolbar` above the grid. Below `lg` it stays a sticky row with
	 * the filter sheet.
	 */
	placement?: "bar" | "sidebar";
}

function isFacetFilterKey(key: ActiveFilter["key"]): key is `f.${string}` {
	return key.startsWith("f.");
}

/** Display names for facets, their values, and the active-filter chips. */
function useFacetLabels(facets: readonly FacetView[]) {
	const tFilter = useTranslations("plp.filterLabels");
	const filterLabel = (key: FilterLabelKey) => tFilter(key);
	const facetTitle = (facet: FacetView) =>
		facet.label ?? (isFilterLabelKey(facet.labelKey) ? filterLabel(facet.labelKey) : facet.id);
	const facetValueLabel = (facet: FacetView | undefined, value: string) => {
		if (facet?.control === "range") {
			const [min, max] = value.split("..");
			return min && max ? `${min} – ${max}` : min ? `≥ ${min}` : `≤ ${max}`;
		}
		if (value === "true" || value === "false") {
			if (facet?.labelKey === "availability") return tFilter(value === "true" ? "inStock" : "outOfStock");
			return tFilter(value === "true" ? "yes" : "no");
		}
		return facet?.values.find((option) => option.value === value)?.label ?? value;
	};
	/** A tree facet selects through one field per level (`categories.lvl1`), not its `id`. */
	const facetForField = (field: string) =>
		facets.find((f) => f.id === field || f.values.some((option) => option.field === field));
	const activeFilterTitle = (key: ActiveFilter["key"]) => {
		if (!isFacetFilterKey(key)) return filterLabel(key);
		const facet = facetForField(key.slice(2));
		return facet ? facetTitle(facet) : key.slice(2);
	};
	const activeFilterValue = (filter: ActiveFilter) =>
		isFacetFilterKey(filter.key)
			? facetValueLabel(facetForField(filter.key.slice(2)), filter.value)
			: (filter.displayValue ?? filter.value);
	/** A tree facet value is a full path ("Apparel > Shirts"); its chip shows the ancestors too. */
	const activeFilterPath = (filter: ActiveFilter) =>
		isFacetFilterKey(filter.key) && facetForField(filter.key.slice(2))?.control === "tree"
			? filter.value.split(" > ").slice(0, -1)
			: filter.path;
	return {
		tFilter,
		filterLabel,
		facetTitle,
		facetValueLabel,
		facetForField,
		activeFilterTitle,
		activeFilterValue,
		activeFilterPath,
	};
}

/** Removable chips for the active filters, plus "Clear all". Renders nothing without filters. */
export function ActiveFilterChips({
	activeFilters,
	facets = [],
	onRemoveFilter,
	onClearFilters,
	className,
}: {
	activeFilters: readonly ActiveFilter[];
	facets?: readonly FacetView[];
	onRemoveFilter?: (key: string, value: string) => void;
	onClearFilters?: () => void;
	className?: string;
}) {
	const t = useTranslations("plp");
	const router = useRouter();
	const { activeFilterTitle, activeFilterValue, activeFilterPath } = useFacetLabels(facets);
	if (activeFilters.length === 0 || !onRemoveFilter || !onClearFilters) return null;
	return (
		<div className={cn("flex items-center gap-2", className)}>
			{activeFilters.map((filter) => (
				<Badge key={`${filter.key}-${filter.value}`} variant="secondary" className="shrink-0 gap-1.5 pr-1.5">
					<span className="text-xs text-muted-foreground">{activeFilterTitle(filter.key)}:</span>
					<CategoryPath path={activeFilterPath(filter)} name={activeFilterValue(filter)} />
					<button
						onClick={() =>
							filter.href ? router.push(filter.href) : onRemoveFilter(filter.key, filter.value)
						}
						className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-background/50"
					>
						<X className="h-3 w-3" />
						<span className="sr-only">{t("removeFilter", { value: activeFilterValue(filter) })}</span>
					</button>
				</Badge>
			))}
			{/* "Clear all" keeps the page's own category or collection */}
			{activeFilters.some((filter) => !filter.href) && (
				<Button
					variant="ghost"
					size="sm"
					className="h-6 shrink-0 px-2 text-xs text-muted-foreground"
					onClick={onClearFilters}
				>
					{t("clearAll")}
				</Button>
			)}
		</div>
	);
}

export function FilterBar({
	resultCount,
	sortValue,
	sortOptions = SORT_OPTIONS,
	onSortChange,
	activeFilters = [],
	onRemoveFilter,
	onClearFilters,
	categoryOptions = [],
	colorOptions = [],
	sizeOptions = [],
	priceRanges = [],
	selectedCategories = [],
	selectedColors = [],
	selectedSizes = [],
	selectedPriceRange = null,
	onCategoryToggle,
	onColorToggle,
	onSizeToggle,
	onPriceRangeChange,
	facets = [],
	selectedFacets = {},
	onFacetToggle,
	onFacetSelect,
	placement = "bar",
}: FilterBarProps) {
	const sidebar = placement === "sidebar";
	const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
	const t = useTranslations("plp");
	const { tFilter, filterLabel, facetTitle, facetValueLabel, facetForField } = useFacetLabels(facets);
	/** A facet the page fixes (category or collection page) shows only as a chip. */
	const offeredFacets = facets.filter((facet) => !facet.pinned);
	const isFacetSelected = (field: string, value: string) => selectedFacets[field]?.includes(value) ?? false;
	const isTreeNodeSelected = (facet: FacetView) => (option: FacetValueView) =>
		isFacetSelected(option.field ?? facet.id, option.value);
	const tree = (facet: FacetView) => (
		<FacetTree
			label={facetTitle(facet)}
			values={facet.values}
			isSelected={isTreeNodeSelected(facet)}
			onSelect={(value) => onFacetSelect?.(facet.id, value)}
		/>
	);
	/** Controls with one selection at a time; `null` for the multi-select lists. */
	const singleSelectBody = (facet: FacetView) => {
		if (facet.control === "tree") return tree(facet);
		if (facet.control === "range" && facet.bounds) {
			const value = selectedFacets[facet.id]?.[0];
			return (
				<FacetRange
					key={value ?? ""}
					label={facetTitle(facet)}
					bounds={facet.bounds}
					value={value}
					onChange={(next) => onFacetSelect?.(facet.id, next ? { value: next } : null)}
				/>
			);
		}
		if (facet.control === "boolean") {
			return (
				<div className="flex flex-wrap gap-2">
					{facet.values.map((option) => {
						const isSelected = isFacetSelected(facet.id, option.value);
						return (
							<button
								key={option.value}
								onClick={() => onFacetSelect?.(facet.id, isSelected ? null : option)}
								aria-pressed={isSelected}
								className={cn(
									"rounded-md border px-3 py-1.5 text-sm transition-colors",
									isSelected
										? "border-foreground bg-foreground text-background"
										: "border-border hover:border-foreground",
								)}
							>
								{facetValueLabel(facet, option.value)}
								{option.count != null && <span className="ml-1 opacity-70">({option.count})</span>}
							</button>
						);
					})}
				</div>
			);
		}
		return null;
	};
	const swatchDot = (option: FacetValueView, size: string) =>
		(option.hex || option.image) && (
			<span className={cn("shrink-0 rounded-full border border-border", size)} style={swatchStyle(option)} />
		);
	const selectedFacetCount = Object.values(selectedFacets).reduce((sum, values) => sum + values.length, 0);

	const hasFilters =
		categoryOptions.length > 0 ||
		colorOptions.length > 0 ||
		sizeOptions.length > 0 ||
		priceRanges.length > 0 ||
		offeredFacets.length > 0;

	const activeFilterCount =
		selectedCategories.length +
		selectedColors.length +
		selectedSizes.length +
		(selectedPriceRange ? 1 : 0) +
		selectedFacetCount;

	const filterSections = (
		<div className="divide-y divide-border">
			{/* Mobile Category Filter */}
			{categoryOptions.length > 0 && onCategoryToggle && (
				<div className="px-4 py-6">
					<h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted-foreground">
						{filterLabel("category")}
					</h3>
					<div className="space-y-3">
						{categoryOptions.map((category) => {
							const isSelected = selectedCategories.includes(category.slug);
							return (
								<button
									key={category.slug}
									onClick={() => onCategoryToggle(category.slug)}
									className="flex w-full items-center gap-3 text-left"
								>
									<span
										className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
											isSelected ? "border-foreground bg-foreground text-background" : "border-border"
										}`}
									>
										{isSelected && <Check className="h-3 w-3" />}
									</span>
									<CategoryPath className="text-sm" path={category.path} name={category.name} />
								</button>
							);
						})}
					</div>
				</div>
			)}

			{/* Mobile Color Filter */}
			{colorOptions.length > 0 && onColorToggle && (
				<div className="px-4 py-6">
					<h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted-foreground">
						{filterLabel("color")}
					</h3>
					<div className="space-y-3">
						{colorOptions.map((color) => {
							const value = optionValue(color);
							const isSelected = selectedColors.includes(value);
							return (
								<button
									key={value}
									onClick={() => onColorToggle(value)}
									className="flex w-full items-center gap-3 text-left"
								>
									<span
										className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
											isSelected ? "border-foreground bg-foreground text-background" : "border-border"
										}`}
									>
										{isSelected && <Check className="h-3 w-3" />}
									</span>
									{color.hex && (
										<span
											className="h-5 w-5 shrink-0 rounded-full border border-border"
											style={{ backgroundColor: color.hex }}
										/>
									)}
									<span className="flex-1 text-sm">{color.name}</span>
									<span className="text-xs text-muted-foreground">({color.count})</span>
								</button>
							);
						})}
					</div>
				</div>
			)}

			{/* Mobile Size Filter */}
			{sizeOptions.length > 0 && onSizeToggle && (
				<div className="px-4 py-6">
					<h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted-foreground">
						{filterLabel("size")}
					</h3>
					<div className="flex flex-wrap gap-2">
						{sizeOptions.map((size) => {
							const value = optionValue(size);
							const isSelected = selectedSizes.includes(value);
							return (
								<button
									key={value}
									onClick={() => onSizeToggle(value)}
									className={`rounded-md border px-4 py-2 text-sm transition-colors ${
										isSelected
											? "border-foreground bg-foreground text-background"
											: "border-border hover:border-foreground"
									}`}
								>
									{size.name}
								</button>
							);
						})}
					</div>
				</div>
			)}

			{onFacetToggle &&
				offeredFacets.map((facet) => (
					<div key={facet.id} className="px-4 py-6">
						<h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted-foreground">
							{facetTitle(facet)}
						</h3>
						{singleSelectBody(facet) ?? (
							<div className="space-y-3">
								{facet.values.map((option) => {
									const isSelected = isFacetSelected(facet.id, option.value);
									return (
										<button
											key={option.value}
											onClick={() => onFacetToggle(facet.id, option.value)}
											aria-pressed={isSelected}
											className="flex w-full items-center gap-3 text-left"
										>
											<span
												className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
													isSelected ? "border-foreground bg-foreground text-background" : "border-border"
												}`}
											>
												{isSelected && <Check className="h-3 w-3" />}
											</span>
											{swatchDot(option, "h-5 w-5")}
											<span className="flex-1 text-sm">{facetValueLabel(facet, option.value)}</span>
											{option.count != null && (
												<span className="text-xs text-muted-foreground">({option.count})</span>
											)}
										</button>
									);
								})}
							</div>
						)}
					</div>
				))}

			{/* Mobile Price Filter */}
			{priceRanges.length > 0 && onPriceRangeChange && (
				<div className="px-4 py-6">
					<h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-muted-foreground">
						{filterLabel("price")}
					</h3>
					<div className="space-y-3">
						{priceRanges.map((range) => {
							const isSelected = selectedPriceRange === range.value;
							return (
								<button
									key={range.value}
									onClick={() => onPriceRangeChange(isSelected ? null : range.value)}
									className="flex w-full items-center gap-3 text-left"
								>
									<span
										className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
											isSelected ? "border-foreground bg-foreground" : "border-border"
										}`}
									>
										{isSelected && <span className="h-2 w-2 rounded-full bg-background" />}
									</span>
									<span className="text-sm">{range.label}</span>
								</button>
							);
						})}
					</div>
				</div>
			)}
		</div>
	);

	return (
		<div
			className={cn(
				"sticky top-16 z-30 border-b border-border bg-background",
				sidebar && "lg:static lg:z-auto lg:border-0",
			)}
		>
			<div className={cn(sidebar ? "py-4 lg:py-0" : "container-content py-4")}>
				{/* Main Filter Row */}
				<div className={cn("flex items-center justify-between gap-4", sidebar && "lg:hidden")}>
					{/* Left: Filters */}
					{/* -mx-1 px-1 py-1 -my-1 provides breathing room for focus rings inside overflow */}
					<div className="scrollbar-hide -mx-1 -my-1 flex items-center gap-2 overflow-x-auto px-1 py-1">
						{/* All Filters Button (Mobile) - Opens Sheet */}
						{hasFilters && (
							<Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
								<SheetTrigger asChild>
									<Button
										variant="outline-solid"
										size="sm"
										className={cn("shrink-0 bg-transparent", !sidebar && "md:hidden")}
									>
										<SlidersHorizontal className="mr-2 h-4 w-4" />
										{t("filtersButton")}
										{activeFilterCount > 0 && (
											<Badge variant="secondary" className="ml-2 h-5 px-1.5 py-0 text-xs">
												{activeFilterCount}
											</Badge>
										)}
									</Button>
								</SheetTrigger>
								<SheetContent side="left" className="flex w-[280px] flex-col p-0">
									<SheetHeader className="flex-row items-center justify-between border-b border-border px-4 py-4">
										<SheetTitle>{t("filtersButton")}</SheetTitle>
										<SheetCloseButton />
									</SheetHeader>

									<div className="flex-1 overflow-y-auto">{filterSections}</div>

									{/* Footer with Clear/Apply buttons */}
									{activeFilterCount > 0 && onClearFilters && (
										<div className="border-t border-border p-4">
											<Button
												variant="outline-solid"
												className="w-full"
												onClick={() => {
													onClearFilters();
													setMobileFiltersOpen(false);
												}}
											>
												{t("clearAllFilters", { count: activeFilterCount })}
											</Button>
										</div>
									)}
								</SheetContent>
							</Sheet>
						)}

						{!sidebar && (
							<>
								{/* Category Filter - counts hidden since filtering is server-side */}
								{categoryOptions.length > 0 && onCategoryToggle && (
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline-solid"
												size="sm"
												className="hidden shrink-0 bg-transparent md:flex"
											>
												{filterLabel("category")}
												{selectedCategories.length > 0 && (
													<Badge variant="secondary" className="ml-2 h-5 px-1.5 py-0 text-xs">
														{selectedCategories.length}
													</Badge>
												)}
												<ChevronDown className="ml-1.5 h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start" className="w-56">
											<DropdownMenuLabel>{filterLabel("category")}</DropdownMenuLabel>
											<DropdownMenuSeparator />
											{categoryOptions.map((category) => (
												<DropdownMenuCheckboxItem
													key={category.slug}
													checked={selectedCategories.includes(category.slug)}
													onCheckedChange={() => onCategoryToggle(category.slug)}
												>
													<CategoryPath path={category.path} name={category.name} />
												</DropdownMenuCheckboxItem>
											))}
										</DropdownMenuContent>
									</DropdownMenu>
								)}

								{/* Color Filter */}
								{colorOptions.length > 0 && onColorToggle && (
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline-solid"
												size="sm"
												className="hidden shrink-0 bg-transparent md:flex"
											>
												{filterLabel("color")}
												{selectedColors.length > 0 && (
													<Badge variant="secondary" className="ml-2 h-5 px-1.5 py-0 text-xs">
														{selectedColors.length}
													</Badge>
												)}
												<ChevronDown className="ml-1.5 h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start" className="w-56">
											<DropdownMenuLabel>{filterLabel("color")}</DropdownMenuLabel>
											<DropdownMenuSeparator />
											{colorOptions.map((color) => {
												const value = optionValue(color);
												return (
													<DropdownMenuCheckboxItem
														key={value}
														checked={selectedColors.includes(value)}
														onCheckedChange={() => onColorToggle(value)}
													>
														{color.hex && (
															<span
																className="mr-2 h-4 w-4 shrink-0 rounded-full border border-border"
																style={{ backgroundColor: color.hex }}
															/>
														)}
														<span className="flex-1">{color.name}</span>
														<span className="text-xs text-muted-foreground">({color.count})</span>
													</DropdownMenuCheckboxItem>
												);
											})}
										</DropdownMenuContent>
									</DropdownMenu>
								)}

								{/* Size Filter */}
								{sizeOptions.length > 0 && onSizeToggle && (
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline-solid"
												size="sm"
												className="hidden shrink-0 bg-transparent md:flex"
											>
												{filterLabel("size")}
												{selectedSizes.length > 0 && (
													<Badge variant="secondary" className="ml-2 h-5 px-1.5 py-0 text-xs">
														{selectedSizes.length}
													</Badge>
												)}
												<ChevronDown className="ml-1.5 h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start" className="w-48">
											<DropdownMenuLabel>{filterLabel("size")}</DropdownMenuLabel>
											<DropdownMenuSeparator />
											{sizeOptions.map((size) => {
												const value = optionValue(size);
												return (
													<DropdownMenuCheckboxItem
														key={value}
														checked={selectedSizes.includes(value)}
														onCheckedChange={() => onSizeToggle(value)}
													>
														<span className="flex-1">{size.name}</span>
														<span className="text-xs text-muted-foreground">({size.count})</span>
													</DropdownMenuCheckboxItem>
												);
											})}
										</DropdownMenuContent>
									</DropdownMenu>
								)}

								{onFacetToggle &&
									offeredFacets.map((facet) => {
										const selectedCount = Object.entries(selectedFacets)
											.filter(([field]) => facetForField(field) === facet)
											.reduce((sum, [, values]) => sum + values.length, 0);
										return (
											<DropdownMenu key={facet.id}>
												<DropdownMenuTrigger asChild>
													<Button
														variant="outline-solid"
														size="sm"
														className="hidden shrink-0 bg-transparent md:flex"
													>
														{facetTitle(facet)}
														{selectedCount > 0 && (
															<Badge variant="secondary" className="ml-2 h-5 px-1.5 py-0 text-xs">
																{selectedCount}
															</Badge>
														)}
														<ChevronDown className="ml-1.5 h-4 w-4 opacity-50" />
													</Button>
												</DropdownMenuTrigger>
												<DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
													<DropdownMenuLabel>{facetTitle(facet)}</DropdownMenuLabel>
													<DropdownMenuSeparator />
													{singleSelectBody(facet) ? (
														<div className="px-2 py-1">{singleSelectBody(facet)}</div>
													) : (
														facet.values.map((option) => (
															<DropdownMenuCheckboxItem
																key={option.value}
																checked={isFacetSelected(facet.id, option.value)}
																onCheckedChange={() => onFacetToggle(facet.id, option.value)}
															>
																{swatchDot(option, "mr-2 h-4 w-4")}
																<span className="flex-1">{facetValueLabel(facet, option.value)}</span>
																{option.count != null && (
																	<span className="text-xs text-muted-foreground">({option.count})</span>
																)}
															</DropdownMenuCheckboxItem>
														))
													)}
												</DropdownMenuContent>
											</DropdownMenu>
										);
									})}

								{/* Price Filter - counts hidden since filtering is server-side */}
								{priceRanges.length > 0 && onPriceRangeChange && (
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline-solid"
												size="sm"
												className="hidden shrink-0 bg-transparent md:flex"
											>
												{filterLabel("price")}
												{selectedPriceRange && (
													<Badge variant="secondary" className="ml-2 h-5 px-1.5 py-0 text-xs">
														1
													</Badge>
												)}
												<ChevronDown className="ml-1.5 h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start" className="w-48">
											<DropdownMenuLabel>{tFilter("priceRange")}</DropdownMenuLabel>
											<DropdownMenuSeparator />
											<DropdownMenuRadioGroup
												value={selectedPriceRange || ""}
												onValueChange={(v) => onPriceRangeChange(v || null)}
											>
												{priceRanges.map((range) => (
													<DropdownMenuRadioItem key={range.value} value={range.value}>
														{range.label}
													</DropdownMenuRadioItem>
												))}
											</DropdownMenuRadioGroup>
										</DropdownMenuContent>
									</DropdownMenu>
								)}
							</>
						)}
					</div>

					<ResultsToolbar
						resultCount={resultCount}
						sortValue={sortValue}
						sortOptions={sortOptions}
						onSortChange={onSortChange}
					/>
				</div>

				{/* Active filters. In the sidebar layout the frame shows them above both columns at `lg`. */}
				<ActiveFilterChips
					activeFilters={activeFilters}
					facets={facets}
					onRemoveFilter={onRemoveFilter}
					onClearFilters={onClearFilters}
					className={cn("scrollbar-hide -mx-1 mt-3 overflow-x-auto px-1 py-1", sidebar && "lg:hidden")}
				/>
				{sidebar && <div className="hidden lg:block [&>div>div]:px-0">{filterSections}</div>}
			</div>
		</div>
	);
}

/** Result count and sort menu. The sidebar layout renders it above the grid. */
export function ResultsToolbar({
	resultCount,
	sortValue,
	sortOptions = SORT_OPTIONS,
	onSortChange,
	className,
}: Pick<FilterBarProps, "resultCount" | "sortValue" | "sortOptions" | "onSortChange"> & {
	className?: string;
}) {
	const t = useTranslations("plp");
	const tSort = useTranslations("plp.sortOptions");
	return (
		<div className={cn("flex shrink-0 items-center gap-3", className)}>
			<span className="hidden text-sm text-muted-foreground sm:block">
				{t("resultCount", { count: resultCount })}
			</span>

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="outline-solid" size="sm" className="bg-transparent">
						{t("sort")}
						<ChevronDown className="ml-1.5 h-4 w-4 opacity-50" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-48">
					<DropdownMenuRadioGroup value={sortValue} onValueChange={(v) => onSortChange(v as SortOption)}>
						{sortOptions.map((option) => (
							<DropdownMenuRadioItem key={option} value={option}>
								{tSort(option)}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
