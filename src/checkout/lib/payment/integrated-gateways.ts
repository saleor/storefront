import {
	DUMMY_GATEWAY_IDS,
	findDummyGateway,
	isDummyPaymentAllowed,
} from "@/checkout/lib/payment/providers/dummy";
import {
	STRIPE_GATEWAY_ID,
	findStripeGateway,
	isStripePaymentEnabled,
} from "@/checkout/lib/payment/providers/stripe";
import { type PaymentGatewayLike, type PaymentSubmitMode } from "./types";

export type IntegratedGatewayType = "stripe" | "dummy";

type IntegratedGatewayDefinition = {
	type: IntegratedGatewayType;
	ids: readonly string[];
	submitMode: PaymentSubmitMode;
	findGateway: (gateways: ReadonlyArray<PaymentGatewayLike>) => PaymentGatewayLike | undefined;
	isEnabled: () => boolean;
};

/**
 * Storefront-integrated payment apps, highest priority first.
 * Add a new Saleor payment app here plus its provider module and UI component.
 */
export const INTEGRATED_GATEWAYS: readonly IntegratedGatewayDefinition[] = [
	{
		type: "stripe",
		ids: [STRIPE_GATEWAY_ID],
		submitMode: "client",
		findGateway: (gateways) => findStripeGateway(gateways),
		isEnabled: isStripePaymentEnabled,
	},
	{
		type: "dummy",
		ids: DUMMY_GATEWAY_IDS,
		submitMode: "server",
		findGateway: (gateways) => findDummyGateway(gateways),
		isEnabled: isDummyPaymentAllowed,
	},
];

/** The only apps `paymentGatewayInitialize` asks. Saleor answers each id; uninstalled ones come back as NOT_FOUND. */
export const INTEGRATED_GATEWAY_IDS: readonly string[] = INTEGRATED_GATEWAYS.flatMap(
	(definition) => definition.ids,
);

export function findEnabledIntegratedGateway(
	gateways: ReadonlyArray<PaymentGatewayLike>,
): { definition: IntegratedGatewayDefinition; gateway: PaymentGatewayLike } | null {
	for (const definition of INTEGRATED_GATEWAYS) {
		if (!definition.isEnabled()) {
			continue;
		}

		const gateway = definition.findGateway(gateways);
		if (gateway) {
			return { definition, gateway };
		}
	}

	return null;
}
