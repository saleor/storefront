import { beforeEach, describe, expect, it, vi } from "vitest";
import { setCheckoutTransport, type CheckoutTransport } from "@/checkout/lib/checkout-transport";
import { DUMMY_GATEWAY_IDS } from "@/checkout/lib/payment/providers/dummy";
import { STRIPE_GATEWAY_ID } from "@/checkout/lib/payment/providers/stripe";
import { discoverPaymentGateways } from "./use-payment-gateways";

const initializePaymentGateways = vi.fn<CheckoutTransport["initializePaymentGateways"]>();

describe("discoverPaymentGateways", () => {
	beforeEach(() => {
		initializePaymentGateways.mockReset();
		setCheckoutTransport({ initializePaymentGateways } as unknown as CheckoutTransport);
	});

	it("asks only the integrated payment apps", async () => {
		initializePaymentGateways.mockResolvedValue({
			ok: true,
			data: { gatewayConfigs: [{ id: STRIPE_GATEWAY_ID, data: null, errors: [] }], errors: [] },
		} as never);

		await expect(discoverPaymentGateways("checkout-1", "failed")).resolves.toEqual({
			status: "ready",
			gateways: [{ id: STRIPE_GATEWAY_ID, data: null, errors: [] }],
		});
		expect(initializePaymentGateways).toHaveBeenCalledWith({
			checkoutId: "checkout-1",
			paymentGateways: [STRIPE_GATEWAY_ID, ...DUMMY_GATEWAY_IDS].map((id) => ({ id })),
		});
	});

	it("maps a failed result to its error", async () => {
		initializePaymentGateways.mockResolvedValue({ ok: false, error: "Saleor said no" });

		await expect(discoverPaymentGateways("checkout-1", "failed")).resolves.toEqual({
			status: "error",
			message: "Saleor said no",
		});
	});

	it("ends in error, not loading, when the call rejects", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		initializePaymentGateways.mockRejectedValue(new Error("server action failed"));

		await expect(discoverPaymentGateways("checkout-1", "failed")).resolves.toEqual({
			status: "error",
			message: "failed",
		});
	});
});
