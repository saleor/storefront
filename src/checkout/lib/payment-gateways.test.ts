import { afterEach, describe, expect, it, vi } from "vitest";
import {
	findDummyGateway,
	getDummyPaymentGuardError,
	getTransactionInitializeError,
	isDummyGateway,
	isDummyPaymentAllowed,
} from "./payment-gateways";
import { buildCheckoutGatewayMessages } from "./payment/gateway-messages";

const gatewayMessages = buildCheckoutGatewayMessages((key) => {
	const templates: Record<string, string> = {
		dummyMissingBody: "Dummy missing",
		noneTitle: "None",
		noneBody: "None body",
		dummyMissingTitle: "Dummy missing title",
		noGatewayConfigured: "No payment gateway configured.",
		stripeUseCardForm: "Use card form",
		paymentFailed: "Payment failed",
		paymentTryAgain: "Payment failed. Please try again.",
		paymentWebhookFailed: "Payment app webhook failed.",
		paymentInitFailed: "Payment could not be initialized.",
	};
	return templates[key] ?? key;
});

describe("isDummyGateway", () => {
	it("matches known dummy app ids", () => {
		expect(isDummyGateway({ id: "saleor.io.dummy-payment-app", name: "Dummy Payment App" })).toBe(true);
	});

	it("does not match other gateway ids", () => {
		expect(isDummyGateway({ id: "mirumee.payments.dummy" })).toBe(false);
		expect(isDummyGateway({ id: "custom.app.id", name: "Dummy Payment Gateway" })).toBe(false);
		expect(isDummyGateway({ id: "custom.dummy.gateway", name: "Dummy" })).toBe(false);
	});
});

describe("isDummyPaymentAllowed", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("allows dummy in development", () => {
		vi.stubEnv("NODE_ENV", "development");
		expect(isDummyPaymentAllowed()).toBe(true);
	});

	it("blocks dummy in production by default", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(isDummyPaymentAllowed()).toBe(false);
	});

	it("allows dummy in production when ALLOW_DUMMY_PAYMENT is set", () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("ALLOW_DUMMY_PAYMENT", "true");
		expect(isDummyPaymentAllowed()).toBe(true);
	});

	it("allows dummy in production when NEXT_PUBLIC_ALLOW_DUMMY_PAYMENT is set", () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("NEXT_PUBLIC_ALLOW_DUMMY_PAYMENT", "true");
		expect(isDummyPaymentAllowed()).toBe(true);
	});
});

describe("getDummyPaymentGuardError", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns null for non-dummy gateways", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(getDummyPaymentGuardError("saleor.app.payment.stripe")).toBeNull();
	});

	it("blocks dummy gateway in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(getDummyPaymentGuardError("saleor.io.dummy-payment-app")).toMatch(/not available/);
	});

	it("allows dummy gateway in development", () => {
		vi.stubEnv("NODE_ENV", "development");
		expect(getDummyPaymentGuardError("saleor.io.dummy-payment-app")).toBeNull();
	});
});

describe("findDummyGateway", () => {
	it("finds the current Saleor dummy app id", () => {
		const gateway = findDummyGateway([
			{ id: "stripe", name: "Stripe" },
			{ id: "saleor.io.dummy-payment-app", name: "Dummy Payment App" },
		]);
		expect(gateway?.id).toBe("saleor.io.dummy-payment-app");
	});
});

describe("getTransactionInitializeError", () => {
	it("returns mutation errors", () => {
		expect(
			getTransactionInitializeError(
				{
					errors: [{ message: "Gateway unavailable" }],
					transaction: { id: "tx-1" },
				},
				gatewayMessages,
			),
		).toBe("Gateway unavailable");
	});

	it("returns webhook delivery guidance for authorization failures", () => {
		expect(
			getTransactionInitializeError(
				{
					transactionEvent: { type: "AUTHORIZATION_FAILURE", message: "Failed to delivery request." },
					transaction: { id: "tx-1" },
				},
				gatewayMessages,
			),
		).toMatch(/webhook/i);
	});

	it("returns message when transaction id is missing", () => {
		expect(
			getTransactionInitializeError({ transactionEvent: { type: "CHARGE_SUCCESS" } }, gatewayMessages),
		).toMatch(/Payment could not be initialized/);
	});

	it("returns null for a successful initialize payload", () => {
		expect(
			getTransactionInitializeError(
				{
					transactionEvent: { type: "CHARGE_SUCCESS" },
					transaction: { id: "tx-1" },
				},
				gatewayMessages,
			),
		).toBeNull();
	});
});
