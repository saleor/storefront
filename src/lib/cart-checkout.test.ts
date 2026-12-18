import { describe, expect, it } from "vitest";
import { withTranslatedCartCheckout } from "./cart-checkout";

describe("withTranslatedCartCheckout", () => {
	it("translates labels and lists selection attributes before the rest", () => {
		const checkout = withTranslatedCartCheckout({
			id: "chk",
			email: null,
			totalPrice: { gross: { amount: 10, currency: "PLN" } },
			lines: [
				{
					id: "line-1",
					quantity: 1,
					totalPrice: { gross: { amount: 10, currency: "PLN" } },
					variant: {
						id: "var-1",
						name: "Black S",
						translation: { name: "Czarny S" },
						product: {
							id: "prod-1",
							name: "Hoodie",
							slug: "hoodie",
							translation: { name: "Bluza" },
							thumbnail: null,
							productType: {
								assignedVariantAttributes: [{ attribute: { slug: "color" } }],
							},
							category: {
								name: "Apparel",
								translation: { name: "Odzież" },
							},
						},
						pricing: null,
						assignedAttributes: [
							{
								attribute: { name: "Material", slug: "material", inputType: null, translation: null },
								plainText: "Cotton",
								plainTextTranslation: "Bawełna",
							},
							{
								attribute: {
									name: "Color",
									slug: "color",
									inputType: null,
									translation: { name: "Kolor" },
								},
								choice: { name: "black", slug: "black", translation: "czarny" },
							},
						],
					},
				},
			],
		});

		const line = checkout.lines[0]!;
		expect(line.variant.product.name).toBe("Bluza");
		expect(line.variant.name).toBe("Czarny S");
		expect(line.variant.product.category?.name).toBe("Odzież");
		expect(line.variant.attributes[0]?.attribute.name).toBe("Kolor");
		expect(line.variant.attributes[0]?.values[0]?.name).toBe("czarny");
		expect(line.variant.attributes[1]?.attribute.name).toBe("Material");
		expect(line.variant.attributes[1]?.values[0]?.name).toBe("Bawełna");
	});
});
