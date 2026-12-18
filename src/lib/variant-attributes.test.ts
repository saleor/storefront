import { describe, expect, it } from "vitest";
import { splitVariantAttributes, toVariantAttribute } from "./variant-attributes";

const attr = (slug: string, name = slug) => ({ slug, name, inputType: null, translation: null });

describe("toVariantAttribute", () => {
	it("reads each assigned attribute kind into values[]", () => {
		const values = (input: Parameters<typeof toVariantAttribute>[0]) => toVariantAttribute(input).values;

		expect(
			values({
				attribute: attr("color"),
				swatch: { name: "Blue", slug: "blue", hexColor: "#0000ff", file: { url: "u" }, translation: null },
			}),
		).toEqual([{ name: "Blue", slug: "blue", hexColor: "#0000ff", file: { url: "u" }, translation: null }]);
		expect(values({ attribute: attr("tags"), choices: [{ name: "A" }, { name: "B" }] })).toEqual([
			{ name: "A" },
			{ name: "B" },
		]);
		expect(values({ attribute: attr("size"), numeric: 42 })).toEqual([{ name: "42" }]);
		expect(values({ attribute: attr("gift", "Gift wrap"), boolean: false })).toEqual([
			{ name: "Gift wrap: No", slug: "false" },
		]);
		expect(values({ attribute: attr("note"), plainText: "Hi", plainTextTranslation: "Cześć" })).toEqual([
			{ name: "Hi", translation: "Cześć" },
		]);
		expect(
			values({
				attribute: attr("care"),
				richText: { blocks: [{ data: { text: "Wash <b>cold</b>" } }, { data: { text: "Dry flat" } }] },
				richTextTranslation: { blocks: [{ data: { text: "Prać w zimnej" } }] },
			}),
		).toEqual([{ name: "Wash cold Dry flat", translation: "Prać w zimnej" }]);
		expect(
			values({
				attribute: attr("manual"),
				fileValue: { url: "https://cdn.example/files/Size%20guide.pdf?v=2" },
			}),
		).toEqual([{ name: "Size guide.pdf", file: { url: "https://cdn.example/files/Size%20guide.pdf?v=2" } }]);
		expect(values({ attribute: attr("designer"), ref: { name: "Jane Doe" } })).toEqual([
			{ name: "Jane Doe" },
		]);
		expect(values({ attribute: attr("pairs"), refs: [{ name: "Cap" }, { name: "Scarf" }] })).toEqual([
			{ name: "Cap" },
			{ name: "Scarf" },
		]);
		expect(values({ attribute: attr("empty") })).toEqual([]);
	});
});

describe("splitVariantAttributes", () => {
	it("splits by the product type's selection slugs and keeps Saleor order", () => {
		const split = splitVariantAttributes(
			[
				{ attribute: attr("material"), choice: { name: "Cotton" } },
				{ attribute: attr("size"), choice: { name: "M" } },
				{ attribute: attr("color"), choice: { name: "Black" } },
			],
			{ assignedVariantAttributes: [{ attribute: { slug: "color" } }, { attribute: { slug: "size" } }] },
		);

		expect(split.selectionAttributes.map((a) => a.attribute.slug)).toEqual(["size", "color"]);
		expect(split.nonSelectionAttributes.map((a) => a.attribute.slug)).toEqual(["material"]);
	});
});
