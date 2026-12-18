"use client";

import { useEffect, useState } from "react";
import { useCheckoutGatewayMessages } from "@/checkout/hooks/use-checkout-gateway-messages";
import { getCheckoutTransport } from "@/checkout/lib/checkout-transport";
import { INTEGRATED_GATEWAY_IDS } from "@/checkout/lib/payment/integrated-gateways";
import { type PaymentGatewayLike } from "@/checkout/lib/payment/types";

export type PaymentGatewaysState =
	| { status: "loading" }
	| { status: "ready"; gateways: ReadonlyArray<PaymentGatewayLike> }
	| { status: "error"; message: string };

/**
 * Asks only the integrated payment apps (listing them keeps an unrelated slow app subscribed to
 * PAYMENT_GATEWAY_INITIALIZE_SESSION from delaying the step). Never throws.
 *
 * Saleor answers every listed id; an app that is not installed comes back as a NOT_FOUND
 * placeholder. Those are dropped so a missing Stripe never shadows an installed Dummy app,
 * and no installed app resolves to `none`.
 */
export async function discoverPaymentGateways(
	checkoutId: string,
	failedMessage: string,
): Promise<Exclude<PaymentGatewaysState, { status: "loading" }>> {
	try {
		const result = await getCheckoutTransport().initializePaymentGateways({
			checkoutId,
			paymentGateways: INTEGRATED_GATEWAY_IDS.map((id) => ({ id })),
		});
		return result.ok
			? {
					status: "ready",
					gateways: (result.data.gatewayConfigs ?? []).filter(
						(gateway) => !gateway.errors?.some((error) => error.code === "NOT_FOUND"),
					),
				}
			: { status: "error", message: result.error };
	} catch (error) {
		console.error("paymentGatewayInitialize failed:", error);
		return { status: "error", message: failedMessage };
	}
}

/** Discovers the checkout's payment apps via `paymentGatewayInitialize`; each entry carries the app's config. */
export function usePaymentGateways(checkoutId: string): PaymentGatewaysState {
	const [settled, setSettled] = useState<{ checkoutId: string; state: PaymentGatewaysState } | null>(null);
	const { paymentInitFailed } = useCheckoutGatewayMessages();

	useEffect(() => {
		let current = true;
		void discoverPaymentGateways(checkoutId, paymentInitFailed).then((state) => {
			if (current) {
				setSettled({ checkoutId, state });
			}
		});
		return () => {
			current = false;
		};
	}, [checkoutId, paymentInitFailed]);

	// A result for a previous checkout is stale: report loading until this checkout's call settles.
	return settled?.checkoutId === checkoutId ? settled.state : { status: "loading" };
}
