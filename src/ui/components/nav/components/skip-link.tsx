"use client";

import { useTranslations } from "next-intl";
import { MAIN_CONTENT_ID } from "./main-content-id";

/**
 * First focusable element on browse pages (WCAG 2.4.1 Bypass Blocks): hidden until it
 * receives keyboard focus, then jumps past the header and mega menu to `<main>`.
 */
export function SkipLink() {
	const t = useTranslations("nav");

	return (
		<a
			href={`#${MAIN_CONTENT_ID}`}
			className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
		>
			{t("skipToContent")}
		</a>
	);
}
