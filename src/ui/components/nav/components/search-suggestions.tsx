"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { resolveLocaleFromSlug } from "@/config/locale";
import { buildStorefrontPath } from "@/lib/storefront-path";
import { LinkWithChannel } from "@/ui/atoms/link-with-channel";
import { SaleorImage } from "@/ui/atoms/saleor-image";
import { formatProductPrice } from "@/ui/components/plp/format-product-price";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 250;
const MIN_CHARS = 2;

/** Engine-neutral suggestion data. Whatever search backend is wired in maps its hits to this. */
export type Suggestions = {
	products: Array<{
		id: string;
		slug: string;
		name: string;
		image?: string;
		price?: number;
		priceStop?: number;
		currency?: string;
	}>;
	/** `ancestors` run root first; a missing slug renders the name without a link. */
	categories: Array<{ slug: string; name: string; ancestors: Array<{ name: string; slug?: string }> }>;
	collections: Array<{ slug: string; name: string; image?: string }>;
	pages: Array<{ slug: string; title: string }>;
};

type Option = { id: string; href: string; content: ReactNode };
type Section = { key: keyof Suggestions; options: Option[] };

function itemPath(kind: string, slug: string): string {
	return `/${kind}/${encodeURIComponent(slug)}`;
}

function toSections(results: Suggestions, locale: string): Section[] {
	const localeBcp47 = resolveLocaleFromSlug(locale).bcp47;
	const products = results.products.map((product) => ({
		id: `product-${product.id}`,
		href: itemPath("products", product.slug),
		content: (
			<span className="flex items-center gap-3">
				<span className="relative h-10 w-10 shrink-0 overflow-hidden rounded bg-secondary">
					{product.image && <SaleorImage src={product.image} alt="" sizes="40px" className="object-cover" />}
				</span>
				<span className="min-w-0 flex-1 truncate">{product.name}</span>
				{product.price != null && product.currency && (
					<span className="shrink-0 text-muted-foreground">
						{formatProductPrice({
							price: product.price,
							priceStop: product.priceStop,
							currency: product.currency,
							localeBcp47,
						})}
					</span>
				)}
			</span>
		),
	}));
	const categories = results.categories.map((category) => ({
		id: `category-${category.slug}`,
		href: itemPath("categories", category.slug),
		content: (
			<span className="flex flex-wrap items-center gap-1">
				{category.ancestors.map((ancestor, index) => (
					<Fragment key={`${ancestor.name}-${index}`}>
						{ancestor.slug ? (
							<LinkWithChannel
								href={itemPath("categories", ancestor.slug)}
								tabIndex={-1}
								className="text-muted-foreground hover:text-foreground hover:underline"
							>
								{ancestor.name}
							</LinkWithChannel>
						) : (
							<span className="text-muted-foreground">{ancestor.name}</span>
						)}
						<span className="text-muted-foreground" aria-hidden>
							→
						</span>
					</Fragment>
				))}
				<span>{category.name}</span>
			</span>
		),
	}));
	const pages = results.pages.map((page) => ({
		id: `page-${page.slug}`,
		href: itemPath("pages", page.slug),
		content: page.title,
	}));
	const collections = results.collections.map((collection) => ({
		id: `collection-${collection.slug}`,
		href: itemPath("collections", collection.slug),
		content: (
			<span className="flex items-center gap-3">
				{collection.image && (
					<span className="relative h-8 w-8 shrink-0 overflow-hidden rounded bg-secondary">
						<SaleorImage src={collection.image} alt="" sizes="32px" className="object-cover" />
					</span>
				)}
				<span className="min-w-0 flex-1 truncate">{collection.name}</span>
			</span>
		),
	}));
	const sections: Section[] = [
		{ key: "products", options: products },
		{ key: "categories", options: categories },
		{ key: "collections", options: collections },
		{ key: "pages", options: pages },
	];
	return sections.filter((section) => section.options.length > 0);
}

/**
 * Header search input with as-you-type suggestions from `loadSuggestions`, debounced. The parent
 * form still submits to `/search`, so Enter without a highlighted option and no-JS both work.
 */
export function SearchSuggestions({
	loadSuggestions,
	locale,
	channel,
	placeholder,
	ariaLabel,
	inputClassName,
}: {
	loadSuggestions: (text: string) => Promise<Suggestions>;
	locale: string;
	channel: string;
	placeholder: string;
	ariaLabel: string;
	inputClassName: string;
}) {
	const t = useTranslations("search.bar");
	const router = useRouter();
	const listboxId = useId();
	const containerRef = useRef<HTMLDivElement>(null);
	const latestRequest = useRef(0);
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<{ query: string; sections: Section[] } | null>(null);
	const [open, setOpen] = useState(false);
	const [activeIndex, setActiveIndex] = useState(-1);

	const text = query.trim();
	const sections = text.length >= MIN_CHARS && results?.query === text ? results.sections : [];
	const options = sections.flatMap((section) => section.options);
	const expanded = open && options.length > 0;

	useEffect(() => {
		if (text.length < MIN_CHARS) return;
		const request = ++latestRequest.current;
		const timer = setTimeout(() => {
			loadSuggestions(text)
				.then((response) => {
					if (request !== latestRequest.current) return;
					setResults({ query: text, sections: toSections(response, locale) });
					setActiveIndex(-1);
				})
				.catch((error: unknown) => {
					if (request === latestRequest.current) console.warn("[search] suggestions failed", error);
				});
		}, DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [loadSuggestions, text, locale]);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [open]);

	const optionId = (index: number) => `${listboxId}-option-${index}`;

	function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Escape") {
			setOpen(false);
			setActiveIndex(-1);
			return;
		}
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			if (options.length === 0) return;
			event.preventDefault();
			setOpen(true);
			setActiveIndex((current) =>
				event.key === "ArrowDown" ? Math.min(current + 1, options.length - 1) : Math.max(current - 1, -1),
			);
			return;
		}
		if (event.key === "Enter" && expanded && options[activeIndex]) {
			event.preventDefault();
			setOpen(false);
			router.push(buildStorefrontPath(locale, channel, options[activeIndex].href));
		}
	}

	// Products on the left, everything else on the right. Option order (arrow keys) follows the same reading order.
	const placed = sections.map((section, i) => ({
		section,
		offset: sections.slice(0, i).reduce((sum, previous) => sum + previous.options.length, 0),
	}));
	const columns = [
		placed.filter(({ section }) => section.key === "products"),
		placed.filter(({ section }) => section.key !== "products"),
	].filter((column) => column.length > 0);
	return (
		<div ref={containerRef}>
			<input
				type="text"
				name="search"
				placeholder={placeholder}
				autoComplete="off"
				required
				role="combobox"
				aria-label={ariaLabel}
				aria-autocomplete="list"
				aria-expanded={expanded}
				aria-controls={listboxId}
				aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
				value={query}
				onChange={(event) => {
					setQuery(event.target.value);
					setOpen(true);
				}}
				onFocus={() => setOpen(true)}
				onKeyDown={onKeyDown}
				className={inputClassName}
			/>
			<div
				id={listboxId}
				role="listbox"
				aria-label={t("suggestions")}
				hidden={!expanded}
				className={cn(
					"absolute right-0 top-full z-50 mt-2 max-h-[70vh] w-[200%] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-border bg-background text-sm text-foreground shadow-lg",
					// `grid` would override the `hidden` attribute, so only while open
					expanded && columns.length > 1 && "grid grid-cols-2 divide-x divide-border",
				)}
			>
				{columns.map((column) => (
					<div key={column.map((entry) => entry.section.key).join("-")} className="min-w-0 py-2">
						{column.map(({ section, offset }) => (
							<div key={section.key} role="group" aria-labelledby={`${listboxId}-${section.key}`}>
								<div
									id={`${listboxId}-${section.key}`}
									className="px-4 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"
								>
									{t(section.key)}
								</div>
								{section.options.map((option, optionIndex) => {
									const index = offset + optionIndex;
									const active = index === activeIndex;
									return (
										<div
											key={option.id}
											id={optionId(index)}
											role="option"
											aria-selected={active}
											className={cn("relative px-4 py-2 hover:bg-secondary", active && "bg-secondary")}
										>
											<LinkWithChannel
												href={option.href}
												tabIndex={-1}
												onClick={() => setOpen(false)}
												className="absolute inset-0"
												aria-hidden
											/>
											<span className="pointer-events-none relative [&_a]:pointer-events-auto">
												{option.content}
											</span>
										</div>
									);
								})}
							</div>
						))}
					</div>
				))}
			</div>
		</div>
	);
}
