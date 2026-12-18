"use client";

import { useMemo } from "react";
import { useCheckoutPaymentMessages } from "@/checkout/hooks/use-checkout-payment-messages";
import { parseStripeGatewayConfig } from "@/checkout/lib/payment/providers/stripe";
import { type PaymentGatewayLike } from "@/checkout/lib/payment/types";

type StripeGatewayConfigState =
	| { status: "ready"; publishableKey: string }
	| { status: "error"; message: string };

/** Reads the Stripe app's publishable key from its `paymentGatewayInitialize` entry. */
export function useStripeGatewayConfig(gateway: PaymentGatewayLike): StripeGatewayConfigState {
	const { stripeConfigFailed, stripeKeyMissing } = useCheckoutPaymentMessages();
	const configError = gateway.errors?.length ? (gateway.errors[0]?.message ?? stripeConfigFailed) : null;
	const publishableKey = parseStripeGatewayConfig(gateway.data)?.stripePublishableKey;

	return useMemo(() => {
		if (configError !== null) {
			return { status: "error", message: configError };
		}
		if (!publishableKey) {
			return { status: "error", message: stripeKeyMissing };
		}
		return { status: "ready", publishableKey };
	}, [configError, publishableKey, stripeKeyMissing]);
}
