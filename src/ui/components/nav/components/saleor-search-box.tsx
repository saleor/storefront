"use client";

import { useCallback } from "react";
import { saleorSearchClient, searchEverything, type SearchBoxConfig } from "@/lib/saleor-search";
import { SearchSuggestions, type Suggestions } from "./search-suggestions";

/** The header search box on Saleor Search: the browser queries the engine with the search-only key. */
export function SaleorSearchBox({
	config,
	...props
}: { config: SearchBoxConfig } & Omit<Parameters<typeof SearchSuggestions>[0], "loadSuggestions">) {
	const loadSuggestions = useCallback(
		async (text: string): Promise<Suggestions> => {
			// Built here, not during render: the client reads `Date.now()`
			const found = await searchEverything(saleorSearchClient(config.searchHost), config.language, text);
			return {
				products: found.products.map((product) => ({
					id: product.productId,
					slug: product.slug,
					name: product.productName ?? "",
					image: product.media?.[0]?.url,
					price: product.minPrice ?? product.price,
					priceStop: product.maxPrice,
					currency: product.currency,
				})),
				categories: found.categories.flatMap((category) =>
					category.slug
						? [
								{
									slug: category.slug,
									name: category.categoryName ?? category.slug,
									ancestors: (category.path ?? []).map((name, index) => ({
										name,
										slug: category.ancestors?.[index]?.slug,
									})),
								},
							]
						: [],
				),
				collections: found.collections.flatMap((collection) =>
					collection.slug
						? [
								{
									slug: collection.slug,
									name: collection.collectionName ?? collection.slug,
									image: collection.backgroundImage?.url,
								},
							]
						: [],
				),
				pages: found.pages.flatMap((page) =>
					page.slug ? [{ slug: page.slug, title: page.title ?? page.slug }] : [],
				),
			};
		},
		[config],
	);
	return <SearchSuggestions loadSuggestions={loadSuggestions} {...props} />;
}
