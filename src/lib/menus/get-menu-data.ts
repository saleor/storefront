import "server-only";

import { MenuGetBySlugDocument, type MenuGetBySlugQuery } from "@/gql/graphql";
import { graphqlLanguageCodeVariables } from "@/lib/graphql-locale";
import { serializeMenuForNav } from "@/lib/menus/serialize-menu-for-nav";
import {
	cachedQuery,
	FOOTER_MENU_SLUG,
	NAVBAR_MENU_SLUG,
	STOREFRONT_MENU_SLUGS,
	type StorefrontMenuSlug,
} from "@/lib/saleor";

export type MenuItem = NonNullable<NonNullable<NonNullable<MenuGetBySlugQuery["menu"]>["items"]>[number]>;

async function queryMenuItems(slug: StorefrontMenuSlug, channel: string, localeSlug: string) {
	const data = await cachedQuery(MenuGetBySlugDocument, {
		profile: STOREFRONT_MENU_SLUGS[slug],
		tag: { channel },
		variables: { slug, channel, ...graphqlLanguageCodeVariables(localeSlug) },
	});

	return data.menu?.items ?? [];
}

export async function getNavbarMenuItems(channel: string, localeSlug: string) {
	"use cache";
	// The header is in the static shell, so this value is re-sent into every page render.
	// Keep it to what the nav draws.
	return serializeMenuForNav(await queryMenuItems(NAVBAR_MENU_SLUG, channel, localeSlug));
}

export async function getFooterMenuItems(channel: string, localeSlug: string) {
	"use cache";
	return queryMenuItems(FOOTER_MENU_SLUG, channel, localeSlug);
}
