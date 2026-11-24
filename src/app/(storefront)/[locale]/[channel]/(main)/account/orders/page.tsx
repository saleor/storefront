import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { getCurrentUserOrders } from "@/lib/account/get-orders";
import { hasAuthSession } from "@/lib/auth/has-auth-session";
import { OrderRow } from "@/ui/components/account/order-row";
import { buildOrderRowLabels } from "@/ui/components/account/order-row-labels";
import { LinkWithChannel } from "@/ui/atoms/link-with-channel";
import { Button } from "@/ui/components/ui/button";
import { accountRoutes } from "@/ui/components/account/routes";
import { AccountOrdersListSkeleton } from "@/ui/components/account/account-skeleton";
import { BuyAgain } from "@/ui/components/account/buy-again";
import { reorderItems } from "@/lib/custom/buy-again";
import { buttonClassName } from "@/ui/components/ui/button";

const ORDERS_PER_PAGE = 10;

type Props = {
	params: Promise<{ locale: string; channel: string }>;
	searchParams: Promise<{ after?: string; view?: string }>;
};

export default function AccountOrdersPage({ params, searchParams }: Props) {
	return (
		<Suspense fallback={<AccountOrdersListSkeleton />}>
			<AccountOrdersContent params={params} searchParams={searchParams} />
		</Suspense>
	);
}

async function AccountOrdersContent({ params, searchParams }: Props) {
	const [{ locale, channel }, { after, view: requestedView }] = await Promise.all([params, searchParams]);
	const view = requestedView === "receipt" || requestedView === "choose" ? requestedView : "quick";
	const tBuy = await getTranslations({ locale, namespace: "account.buyAgain" });
	const t = await getTranslations({ locale, namespace: "account.orders" });
	const tErrors = await getTranslations({ locale, namespace: "account.errors" });
	const tOrder = await getTranslations({ locale, namespace: "account" });
	const tStatus = await getTranslations({ locale, namespace: "account.orderStatus" });

	if (!(await hasAuthSession())) {
		return <AccountOrdersError title={t("title")} message={t("signInRequired")} />;
	}

	const result = await getCurrentUserOrders(locale, ORDERS_PER_PAGE, after);

	if (!result.ok) {
		return <AccountOrdersError title={t("title")} message={tErrors("loadOrdersFailed")} />;
	}

	if (!result.data.me) {
		return <AccountOrdersError title={t("title")} message={t("signInRequired")} />;
	}

	const ordersConnection = result.data.me.orders;
	const orders = ordersConnection?.edges ?? [];
	const pageInfo = ordersConnection?.pageInfo;
	const totalCount = ordersConnection?.totalCount ?? 0;

	return (
		<div className="space-y-6">
			<div>
				<h1 className="text-balance text-h1">{t("title")}</h1>
				<p className="mt-1 text-sm text-muted-foreground">{t("count", { count: totalCount })}</p>
			</div>

			{orders.length === 0 ? (
				<div className="rounded-lg border border-dashed p-8 text-center">
					<p className="text-muted-foreground">{t("empty")}</p>
				</div>
			) : (
				<>
					{requestedView && (
						<nav
							aria-label={tBuy("compare")}
							className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/50 p-3"
						>
							<span className="mr-1 text-xs font-semibold text-muted-foreground">{tBuy("compare")}</span>
							{(["quick", "receipt", "choose"] as const).map((option) => (
								<LinkWithChannel
									key={option}
									href={`${accountRoutes.orders}?${new URLSearchParams({ view: option, ...(after ? { after } : {}) })}`}
									aria-current={view === option ? "page" : undefined}
									className={buttonClassName({
										size: "sm",
										variant: view === option ? "default" : "ghost",
										asLink: true,
									})}
								>
									{tBuy(option)}
								</LinkWithChannel>
							))}
						</nav>
					)}
					<div className="space-y-4">
						{orders.map(({ node: order }) => (
							<article key={order.id} className="rounded-lg border">
								<OrderRow
									order={order}
									localeSlug={locale}
									labels={buildOrderRowLabels(tOrder, tStatus, order)}
									grouped
								/>
								<BuyAgain
									key={view}
									view={view}
									items={reorderItems(order, channel)}
									orderId={order.id}
									channel={channel}
									locale={locale}
									after={after}
								/>
							</article>
						))}
					</div>

					{pageInfo?.hasNextPage && pageInfo.endCursor && (
						<div className="flex justify-center pt-2">
							<LinkWithChannel
								href={`${accountRoutes.orders}?${new URLSearchParams({ after: pageInfo.endCursor, ...(requestedView ? { view } : {}) })}`}
							>
								<Button variant="outline-solid">{t("loadMore")}</Button>
							</LinkWithChannel>
						</div>
					)}
				</>
			)}
		</div>
	);
}

function AccountOrdersError({ title, message }: { title: string; message: string }) {
	return (
		<div className="space-y-6">
			<div>
				<h1 className="text-balance text-h1">{title}</h1>
			</div>
			<div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
				{message}
			</div>
		</div>
	);
}
