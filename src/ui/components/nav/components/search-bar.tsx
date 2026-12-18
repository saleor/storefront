import { redirect } from "next/navigation";
import { SearchIcon } from "lucide-react";
import { SALEOR_SEARCH_API_KEY, languageSettings, type SearchBoxConfig } from "@/lib/saleor-search";
import { getSaleorSearchSettings } from "@/lib/custom/saleor-search";
import { buildStorefrontPath } from "@/lib/storefront-path";
import { SaleorSearchBox } from "./saleor-search-box";

const INPUT_CLASS_NAME =
	"hover:bg-secondary/80 focus:outline-hidden h-10 w-full rounded-lg border border-transparent bg-secondary py-2 pl-11 pr-4 text-sm text-foreground transition-all placeholder:text-muted-foreground hover:border-border focus:border-ring focus:bg-background focus:ring-1 focus:ring-ring";

/** What the browser search box needs; `null` (a plain search box) when the channel has no indexes or settings fail. */
async function searchBoxConfig(channel: string, locale: string): Promise<SearchBoxConfig | null> {
	if (!SALEOR_SEARCH_API_KEY) return null;
	try {
		const settings = await getSaleorSearchSettings();
		const language = languageSettings(settings, channel, locale);
		if (!language) return null;
		// Filters and sort orders belong to listings: keep them out of the page
		return {
			searchHost: settings.searchHost,
			language: { ...language, products: { ...language.products, facets: [], sorts: [], attributes: [] } },
			fractionDigits: settings.channels[channel]!.fractionDigits,
		};
	} catch (error) {
		console.warn("[search] settings unavailable, search box without suggestions", error);
		return null;
	}
}

export const SearchBar = async ({
	locale,
	channel,
	placeholder,
	srOnlyLabel,
}: {
	locale: string;
	channel: string;
	placeholder: string;
	srOnlyLabel: string;
}) => {
	async function onSubmit(formData: FormData) {
		"use server";
		const search = formData.get("search") as string;
		if (search && search.trim().length > 0) {
			redirect(`${buildStorefrontPath(locale, channel, "/search")}?query=${encodeURIComponent(search)}`);
		}
	}

	const config = await searchBoxConfig(channel, locale);
	const icon = (
		<span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
			<SearchIcon
				className="h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-foreground"
				aria-hidden
			/>
		</span>
	);

	return (
		<form action={onSubmit} className="group relative w-full max-w-md">
			{config ? (
				// Not a <label>: the suggestion list must not become part of the input's name.
				<div className="relative">
					{icon}
					<SaleorSearchBox
						config={config}
						locale={locale}
						channel={channel}
						placeholder={placeholder}
						ariaLabel={srOnlyLabel}
						inputClassName={INPUT_CLASS_NAME}
					/>
				</div>
			) : (
				<label className="relative block">
					<span className="sr-only">{srOnlyLabel}</span>
					{icon}
					<input
						type="text"
						name="search"
						placeholder={placeholder}
						autoComplete="off"
						required
						className={INPUT_CLASS_NAME}
					/>
				</label>
			)}
		</form>
	);
};
