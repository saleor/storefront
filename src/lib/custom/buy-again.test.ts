import { describe, expect, it } from "vitest";
import { planReorder, reorderItems } from "./buy-again";

const order = {
	channel: { slug: "retail" },
	lines: [
		{
			id: "1",
			productName: "Tee",
			variantName: "S",
			quantity: 4,
			variant: { id: "s", quantityAvailable: 3, product: { isAvailableForPurchase: true } },
		},
		{ id: "2", productName: "Retired", variantName: "", quantity: 1, variant: null },
		{
			id: "3",
			productName: "Hidden",
			variantName: "",
			quantity: 2,
			variant: { id: "h", quantityAvailable: 8, product: { isAvailableForPurchase: false } },
		},
		{
			id: "4",
			productName: "Mug",
			variantName: "",
			quantity: 2,
			variant: { id: "m", quantityAvailable: null, product: { isAvailableForPurchase: true } },
		},
	],
};
describe("buy again", () => {
	it("keeps the historical names and excludes deleted, unlisted, and excess units", () => {
		expect(reorderItems(order, "retail").map(({ name, available }) => [name, available])).toEqual([
			["Tee", 3],
			["Retired", 0],
			["Hidden", 0],
			["Mug", 2],
		]);
	});
	it("does not reorder products into a different channel", () => {
		expect([...planReorder(reorderItems(order, "outlet"), [])]).toEqual([]);
	});
	it("adds only remaining capacity across existing cart lines and duplicate past lines", () => {
		const items = reorderItems(order, "retail");
		expect([
			...planReorder(
				[...items, items[0]],
				[
					{ variant: { id: "s" }, quantity: 1 },
					{ variant: { id: "s" }, quantity: 1 },
				],
			),
		]).toEqual([
			["s", 1],
			["m", 2],
		]);
	});
	it("never substitutes a variant or adds units already at the stock limit", () => {
		expect([
			...planReorder(reorderItems(order, "retail").slice(0, 3), [{ variant: { id: "s" }, quantity: 3 }]),
		]).toEqual([]);
	});
});
