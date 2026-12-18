"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type CheckoutFragment } from "@/checkout/graphql";
import { getCheckoutTransport } from "@/checkout/lib/checkout-transport";
import { type PaymentGatewayLike } from "@/checkout/lib/payment/types";

export type PaymentGatewaysState =
	| { status: "loading" }
	| { status: "ready"; gateways: ReadonlyArray<PaymentGatewayLike> }
	| { status: "error"; message: string };

/** A background refresh never downgrades a ready state to loading or error. */
export function nextPaymentGatewaysState(
	previous: PaymentGatewaysState,
	next: PaymentGatewaysState,
	background: boolean,
): PaymentGatewaysState {
	return background && previous.status === "ready" && next.status !== "ready" ? previous : next;
}

/**
 * Discovers the checkout's payment apps via `paymentGatewayInitialize` (no gateway list, so Saleor
 * asks every app subscribed to PAYMENT_GATEWAY_INITIALIZE_SESSION). Each entry carries the app's
 * config (e.g. Stripe's publishable key). Refreshes in the background when the billing country changes.
 */
export function usePaymentGateways(
	checkout: Pick<CheckoutFragment, "id" | "billingAddress">,
): PaymentGatewaysState {
	const [state, setState] = useState<PaymentGatewaysState>({ status: "loading" });
	const checkoutId = checkout.id;

	const load = useCallback(
		async (background: boolean) => {
			const apply = (next: PaymentGatewaysState) =>
				setState((previous) => nextPaymentGatewaysState(previous, next, background));

			apply({ status: "loading" });
			const result = await getCheckoutTransport().initializePaymentGateways({ checkoutId });
			apply(
				result.ok
					? { status: "ready", gateways: result.data.gatewayConfigs ?? [] }
					: { status: "error", message: result.error },
			);
		},
		[checkoutId],
	);

	useEffect(() => {
		void load(false);
	}, [load]);

	const billingCountry = checkout.billingAddress?.country?.code;
	const previousBillingCountry = useRef(billingCountry);
	useEffect(() => {
		if (!billingCountry || billingCountry === previousBillingCountry.current) {
			return;
		}
		previousBillingCountry.current = billingCountry;
		void load(true);
	}, [billingCountry, load]);

	return state;
}
