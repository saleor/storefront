"use client";

import { type FC } from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCheckoutGatewayMessages } from "@/checkout/hooks/use-checkout-gateway-messages";
import { getUnsupportedGatewayMessage } from "@/checkout/lib/payment-gateways";
import { isIntegratedPaymentProvider, type ResolvedPaymentProvider } from "@/checkout/lib/payment";

type PaymentGatewayAlertsProps = {
	provider: ResolvedPaymentProvider;
};

export const PaymentGatewayAlerts: FC<PaymentGatewayAlertsProps> = ({ provider }) => {
	const gatewayMessages = useCheckoutGatewayMessages();
	const t = useTranslations("checkout.gateways");

	if (isIntegratedPaymentProvider(provider)) {
		return null;
	}

	if (provider.type === "none") {
		return (
			<div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
				<AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
				<div>
					<p className="font-medium text-amber-800">{t("noneTitle")}</p>
					<p className="mt-1 text-sm text-amber-700">{t("noneBody")}</p>
				</div>
			</div>
		);
	}

	if (provider.type === "unsupported") {
		return (
			<div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
				<AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
				<div>
					<p className="font-medium text-amber-800">{t("unsupportedTitle")}</p>
					<p className="mt-1 text-sm text-amber-700">
						{getUnsupportedGatewayMessage(provider.gateways, gatewayMessages)}
					</p>
				</div>
			</div>
		);
	}

	return (
		<div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
			<AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
			<div>
				<p className="font-medium text-amber-800">{t("dummyMissingTitle")}</p>
				<p className="mt-1 text-sm text-amber-700">{t("dummyMissingBody")}</p>
			</div>
		</div>
	);
};
