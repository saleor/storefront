import { findEnabledIntegratedGateway } from "./integrated-gateways";
import { type PaymentGatewayLike, type ResolvedPaymentProvider } from "./types";

/** Picks the payment integration from the payment apps `paymentGatewayInitialize` returned. */
export function resolvePaymentProvider(
	gateways: ReadonlyArray<PaymentGatewayLike> | null | undefined,
): ResolvedPaymentProvider {
	const list = gateways ?? [];

	const integrated = findEnabledIntegratedGateway(list);
	if (integrated) {
		return {
			type: integrated.definition.type,
			gateway: integrated.gateway,
			submitMode: integrated.definition.submitMode,
		};
	}

	// Apps disabled for this environment (dummy in production, Stripe without its flag) count as absent.
	return { type: "none" };
}

/** Client-driven gateways render their own Pay button (e.g. Stripe Elements). */
export function usesClientPaymentSubmit(provider: ResolvedPaymentProvider): boolean {
	return provider.type === "stripe" || provider.type === "dummy" ? provider.submitMode === "client" : false;
}

/** Whether the checkout Pay button can run for the resolved provider. */
export function canSubmitPayment(provider: ResolvedPaymentProvider): boolean {
	return provider.type === "dummy" && provider.submitMode === "server";
}
