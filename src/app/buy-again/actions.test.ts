import { beforeEach, expect, it, vi } from "vitest";
import { buyAgain } from "./actions";

const api = vi.hoisted(() => ({
	getCurrentUserOrders: vi.fn(),
	getIdFromCookies: vi.fn(),
	find: vi.fn(),
	findOrCreate: vi.fn(),
	saveIdToCookie: vi.fn(),
	mutate: vi.fn(),
	refresh: vi.fn(),
}));
vi.mock("@/lib/account/get-orders", () => api);
vi.mock("@/lib/checkout", () => api);
vi.mock("@/lib/saleor", () => api);
vi.mock("next/cache", () => api);

const input = { channel: "retail", locale: "en", orderId: "order" };
const order = {
	id: "order",
	channel: { slug: "retail" },
	lines: [
		{
			id: "tee",
			quantity: 2,
			productName: "Tee",
			variantName: "S",
			variant: { id: "small", quantityAvailable: 10, product: { isAvailableForPurchase: true } },
		},
		{
			id: "mug",
			quantity: 1,
			productName: "Mug",
			variantName: "",
			variant: { id: "blue", quantityAvailable: 1, product: { isAvailableForPurchase: true } },
		},
		{ id: "retired", quantity: 1, productName: "Tote", variantName: "", variant: null },
	],
};

beforeEach(() => {
	vi.resetAllMocks();
	api.getCurrentUserOrders.mockResolvedValue({
		ok: true,
		data: { me: { orders: { edges: [{ node: order }] } } },
	});
	api.getIdFromCookies.mockResolvedValue("my-cart");
	api.find.mockResolvedValue({ id: "my-cart", lines: [] });
	api.mutate.mockResolvedValue({
		ok: true,
		data: { checkoutLinesAdd: { checkout: { id: "my-cart" }, errors: [] } },
	});
});

it("does not touch a checkout for an order outside the customer's history", async () => {
	expect(await buyAgain({ ...input, orderId: "another-order" })).toEqual({
		added: 0,
		skipped: 0,
		failed: true,
	});
	expect(api.getIdFromCookies).not.toHaveBeenCalled();
	expect(api.mutate).not.toHaveBeenCalled();
});

it("appends only the shopper's selected order line to the existing checkout", async () => {
	expect(await buyAgain({ ...input, selected: ["tee", "not-an-order-line"] })).toEqual({
		added: 2,
		skipped: 0,
		failed: false,
	});
	expect(api.mutate).toHaveBeenCalledTimes(1);
	expect(api.mutate.mock.calls[0][1].variables).toEqual({
		id: "my-cart",
		line: { variantId: "small", quantity: 2 },
	});
	expect(api.findOrCreate).not.toHaveBeenCalled();
});

it("keeps later available lines when an earlier line sells out during the click", async () => {
	api.mutate.mockResolvedValueOnce({
		ok: true,
		data: { checkoutLinesAdd: { checkout: null, errors: [{ code: "INSUFFICIENT_STOCK" }] } },
	});
	expect(await buyAgain(input)).toEqual({ added: 1, skipped: 3, failed: false });
	expect(api.mutate).toHaveBeenCalledTimes(2);
	expect(api.refresh).toHaveBeenCalledOnce();
});

it("does not create a checkout for an all-unavailable selection", async () => {
	expect(await buyAgain({ ...input, selected: ["retired"] })).toEqual({
		added: 0,
		skipped: 1,
		failed: false,
	});
	expect(api.findOrCreate).not.toHaveBeenCalled();
	expect(api.mutate).not.toHaveBeenCalled();
});
