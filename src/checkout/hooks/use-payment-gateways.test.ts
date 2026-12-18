import { describe, expect, it } from "vitest";
import { nextPaymentGatewaysState, type PaymentGatewaysState } from "./use-payment-gateways";

const ready: PaymentGatewaysState = { status: "ready", gateways: [{ id: "saleor.app.payment.stripe" }] };
const error: PaymentGatewaysState = { status: "error", message: "boom" };
const loading: PaymentGatewaysState = { status: "loading" };

describe("nextPaymentGatewaysState", () => {
	it("moves loading to ready or error on the initial load", () => {
		expect(nextPaymentGatewaysState(loading, ready, false)).toBe(ready);
		expect(nextPaymentGatewaysState(loading, error, false)).toBe(error);
	});

	it("keeps a ready state when a background refresh loads or fails", () => {
		expect(nextPaymentGatewaysState(ready, loading, true)).toBe(ready);
		expect(nextPaymentGatewaysState(ready, error, true)).toBe(ready);
	});

	it("replaces a ready state with fresher gateways from a background refresh", () => {
		const refreshed: PaymentGatewaysState = { status: "ready", gateways: [] };
		expect(nextPaymentGatewaysState(ready, refreshed, true)).toBe(refreshed);
	});

	it("lets a background refresh recover from an error", () => {
		expect(nextPaymentGatewaysState(error, loading, true)).toBe(loading);
		expect(nextPaymentGatewaysState(error, ready, true)).toBe(ready);
	});
});
