"use client";

import { type FC } from "react";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { isIntegratedPaymentProvider, type ResolvedPaymentProvider } from "@/checkout/lib/payment";

type PaymentGatewayAlertsProps = {
	provider: ResolvedPaymentProvider;
};

export const PaymentGatewayAlerts: FC<PaymentGatewayAlertsProps> = ({ provider }) => {
	const t = useTranslations("checkout.gateways");

	if (isIntegratedPaymentProvider(provider)) {
		return null;
	}

	return (
		<div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
			<AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
			<div>
				<p className="font-medium text-amber-800">{t("noneTitle")}</p>
				<p className="mt-1 text-sm text-amber-700">{t("noneBody")}</p>
			</div>
		</div>
	);
};
