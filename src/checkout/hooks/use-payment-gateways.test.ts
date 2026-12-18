import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCheckoutTransport, type CheckoutTransport } from "@/checkout/lib/checkout-transport";
import { DUMMY_GATEWAY_IDS } from "@/checkout/lib/payment/providers/dummy";
import { STRIPE_GATEWAY_ID } from "@/checkout/lib/payment/providers/stripe";
import { resolvePaymentProvider } from "@/checkout/lib/payment/resolve-provider";
import { discoverPaymentGateways } from "./use-payment-gateways";

const notFound = (id: string) => ({
	id,
	data: null,
	errors: [{ field: "id", message: "Active app ... not found.", code: "NOT_FOUND" }],
});
const installed = (id: string) => ({ id, data: null, errors: [] as ReturnType<typeof notFound>["errors"] });

async function providerFor(gatewayConfigs: ReturnType<typeof notFound>[]) {
	initializePaymentGateways.mockResolvedValue({ ok: true, data: { gatewayConfigs, errors: [] } } as never);
	const state = await discoverPaymentGateways("checkout-1", "failed");
	if (state.status !== "ready") throw new Error("expected ready");
	return resolvePaymentProvider(state.gateways).type;
}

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

	describe("with Saleor's NOT_FOUND placeholders for uninstalled apps (dev: both apps enabled)", () => {
		beforeEach(() => {
			vi.stubEnv("NODE_ENV", "development");
		});
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		it("uses Dummy when only Dummy is installed", async () => {
			await expect(providerFor([notFound(STRIPE_GATEWAY_ID), installed(DUMMY_GATEWAY_IDS[0])])).resolves.toBe(
				"dummy",
			);
		});

		it("uses Stripe when only Stripe is installed", async () => {
			await expect(providerFor([installed(STRIPE_GATEWAY_ID), notFound(DUMMY_GATEWAY_IDS[0])])).resolves.toBe(
				"stripe",
			);
		});

		it("prefers Stripe when both are installed", async () => {
			await expect(
				providerFor([installed(STRIPE_GATEWAY_ID), installed(DUMMY_GATEWAY_IDS[0])]),
			).resolves.toBe("stripe");
		});

		it("resolves to none when neither is installed", async () => {
			await expect(providerFor([notFound(STRIPE_GATEWAY_ID), notFound(DUMMY_GATEWAY_IDS[0])])).resolves.toBe(
				"none",
			);
		});

		it("keeps an installed app's own error (e.g. Stripe not configured for the channel)", async () => {
			const misconfigured = {
				id: STRIPE_GATEWAY_ID,
				data: null,
				errors: [{ field: "id", message: "No config", code: "INVALID" }],
			};
			initializePaymentGateways.mockResolvedValue({
				ok: true,
				data: { gatewayConfigs: [misconfigured], errors: [] },
			} as never);
			await expect(discoverPaymentGateways("checkout-1", "failed")).resolves.toEqual({
				status: "ready",
				gateways: [misconfigured],
			});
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
