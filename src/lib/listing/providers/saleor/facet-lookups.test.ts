import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLP_FACETS } from "@/config/facets";
import { PLP_FACET_ATTRIBUTE_FIELDS } from "./to-card";

// ProductListItem looks facet attributes up by slug (a full `assignedAttributes` list blows Saleor's
// query cost cap). Changing PLP_FACETS without the query would silently drop swatches and chips.
const query = readFileSync(join(process.cwd(), "src/graphql/ProductListItem.graphql"), "utf8");
const variantSample = query.slice(query.indexOf("productVariants("));
const lookups = [...variantSample.matchAll(/(\w+): assignedAttribute\(slug: "([^"]+)"\)/g)].map(
	([, field, slug]) => ({
		field,
		slug,
	}),
);

describe("ProductListItem facet lookups", () => {
	it("look up every PLP_FACETS Saleor attribute slug", () => {
		const facetSlugs = PLP_FACETS.flatMap((facet) => facet.source.saleor.attributes);
		expect(lookups.map((lookup) => lookup.slug).sort()).toEqual([...facetSlugs].sort());
	});

	it("are all read by the card mapper", () => {
		expect(lookups.map((lookup) => lookup.field).sort()).toEqual([...PLP_FACET_ATTRIBUTE_FIELDS].sort());
	});
});
