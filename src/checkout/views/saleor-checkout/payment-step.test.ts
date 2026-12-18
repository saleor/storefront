import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type CheckoutFragment } from "@/checkout/graphql";
import { type PaymentGatewaysState } from "@/checkout/hooks/use-payment-gateways";
import { PaymentStep } from "./payment-step";

const gateways = vi.hoisted(() => ({ state: { status: "loading" } as PaymentGatewaysState }));

vi.mock("@/checkout/hooks/use-payment-gateways", () => ({ usePaymentGateways: () => gateways.state }));
vi.mock("@/checkout/components/payment/stripe/authorized-payment-recovery", () => ({
	AuthorizedPaymentRecovery: () => "RECOVERY_BANNER",
}));
vi.mock("@/checkout/hooks/use-checkout-payment", () => ({
	useCheckoutPayment: () => ({
		submit: vi.fn(),
		errors: {},
		setPaymentError: vi.fn(),
		setBillingErrors: vi.fn(),
		setPriceChangeNotice: vi.fn(),
		priceChangeNotice: null,
		provider: { type: "none" },
		canSubmit: false,
		isLoading: false,
		isCompletingOrder: false,
	}),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/checkout/hooks/use-sync-checkout-router-url", () => ({ useSyncCheckoutRouterUrl: () => {} }));
vi.mock("@/checkout/providers/checkout-availability", () => ({
	useCheckoutAvailability: () => ({ availabilityIssue: null }),
}));
vi.mock("@/checkout/providers/checkout-payment-return-error", () => ({
	useCheckoutPaymentReturnError: () => ({ error: null, clearError: () => {} }),
}));
vi.mock("@/checkout/hooks/use-user", () => ({ useUser: () => ({ user: null, authenticated: false }) }));
vi.mock("@/checkout/hooks/use-checkout-steps", () => ({ useCheckoutStepNumber: () => 3 }));
vi.mock("@/checkout/hooks/use-available-shipping-countries", () => ({
	useAvailableShippingCountries: () => ({ resolveBlankCountry: (code?: string) => code ?? "US" }),
}));
vi.mock("./checkout-summary-context", () => ({
	CheckoutSummaryContext: () => null,
	buildPaymentSummaryRows: () => [],
	useCheckoutSummaryLabels: () => ({}),
}));
vi.mock("./mobile-sticky-action", () => ({ MobileStickyAction: () => null }));
vi.mock("@/checkout/components/payment", () => ({
	PaymentGatewayAlerts: () => null,
	PaymentMethodArea: () => null,
	PaymentError: ({ message }: { message?: string }) => message ?? null,
	PaymentTrustSignals: () => null,
	BillingAddressSection: () => null,
}));

function renderPaymentStep(state: PaymentGatewaysState, total: number): string {
	gateways.state = state;
	const checkout = {
		id: "checkout-1",
		isShippingRequired: false,
		shippingAddress: null,
		billingAddress: null,
		problems: [],
		totalPrice: { gross: { amount: total, currency: "USD" } },
	} as unknown as CheckoutFragment;
	return renderToStaticMarkup(createElement(PaymentStep, { checkout, onBack: () => {} }));
}

describe("PaymentStep authorized-payment recovery", () => {
	it("offers to complete the order while payment app discovery is loading", () => {
		expect(renderPaymentStep({ status: "loading" }, 10)).toContain("RECOVERY_BANNER");
	});

	it("offers to complete the order after payment app discovery fails", () => {
		const html = renderPaymentStep({ status: "error", message: "DISCOVERY_FAILED" }, 10);
		expect(html).toContain("DISCOVERY_FAILED");
		expect(html).toContain("RECOVERY_BANNER");
	});

	it("does not render it for a free order", () => {
		expect(renderPaymentStep({ status: "error", message: "x" }, 0)).not.toContain("RECOVERY_BANNER");
	});
});
