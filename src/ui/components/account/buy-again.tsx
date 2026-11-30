"use client";

import { useState, useTransition } from "react";
import { Check, ListChecks, ReceiptText, RotateCcw, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { buyAgain } from "@/app/buy-again/actions";
import { bumpChromeVersion } from "@/lib/chrome-sync";
import { type ReorderItem } from "@/lib/custom/buy-again";
import { useCart } from "@/ui/components/cart/cart-context";
import { Button } from "@/ui/components/ui/button";

export type ReorderView = "quick" | "receipt" | "choose";

export function BuyAgain({
	view,
	items,
	orderId,
	locale,
	channel,
	after,
}: {
	view: ReorderView;
	items: ReorderItem[];
	orderId: string;
	locale: string;
	channel: string;
	after?: string;
}) {
	const t = useTranslations("account.buyAgain");
	const { openCart } = useCart();
	const [excluded, setExcluded] = useState<string[]>([]);
	const [result, setResult] = useState<Awaited<ReturnType<typeof buyAgain>> | null>(null);
	const [pending, startTransition] = useTransition();
	const choices = items.filter((item) => item.available > 0 && !excluded.includes(item.id));
	const count = choices.reduce((sum, item) => sum + item.available, 0);
	const all = items.reduce((sum, item) => sum + item.requested, 0);
	const Icon = view === "choose" ? ListChecks : view === "receipt" ? ReceiptText : RotateCcw;
	const submit = () =>
		startTransition(async () => {
			try {
				const response = await buyAgain({
					orderId,
					locale,
					channel,
					after,
					selected: view === "choose" ? choices.map((item) => item.id) : undefined,
				});
				setResult(response);
				if (response.added || response.failed) bumpChromeVersion();
			} catch {
				setResult({ added: 0, skipped: 0, failed: true });
			}
		});
	const addButton = (
		<Button
			type="button"
			size="sm"
			variant={view === "quick" ? "outline-solid" : "default"}
			disabled={pending || count === 0 || !!result?.added || !!result?.failed}
			onClick={submit}
		>
			{result?.added ? <Check size={16} /> : <ShoppingBag size={16} />}
			{pending
				? t("adding")
				: result?.added
					? t("added")
					: view === "quick"
						? t("quickButton")
						: t("addCount", { count })}
		</Button>
	);
	return (
		<section aria-label={t("quickButton")} className="space-y-3 px-4 pb-4 pt-3 sm:px-5">
			{view === "quick" ? (
				<div className="flex flex-wrap items-center justify-between gap-3">
					<span className="text-sm text-muted-foreground">{t("ready", { count, all })}</span>
					{addButton}
				</div>
			) : (
				<>
					<div className="flex items-center gap-2 text-sm font-semibold">
						<Icon size={17} />
						{t(view === "receipt" ? "receiptTitle" : "chooseTitle")}
					</div>
					{view === "choose" && <p className="text-sm text-muted-foreground">{t("chooseHint")}</p>}
					<ul className={view === "choose" ? "grid gap-2 sm:grid-cols-2" : "divide-y divide-border"}>
						{items.map((item) => {
							const name = (
								<span className="font-medium">
									{item.name}
									{item.option && <span className="text-muted-foreground"> · {item.option}</span>}
								</span>
							);
							const stock = !item.available
								? t("unavailable")
								: item.available < item.requested
									? t("limited", { count: item.available, all: item.requested })
									: t("quantity", { count: item.available });
							return (
								<li key={item.id}>
									{view === "choose" ? (
										<label className="has-checked:border-foreground has-checked:bg-secondary/30 flex h-full items-center gap-3 rounded-lg border p-3 text-sm">
											<input
												type="checkbox"
												className="size-4 accent-foreground"
												disabled={!item.available || pending || !!result?.added || !!result?.failed}
												checked={!!item.available && !excluded.includes(item.id)}
												onChange={(event) =>
													setExcluded(
														event.target.checked
															? excluded.filter((id) => id !== item.id)
															: [...excluded, item.id],
													)
												}
											/>
											<span>
												{name}
												<span className="block text-xs text-muted-foreground">{stock}</span>
											</span>
										</label>
									) : (
										<div className="flex items-baseline justify-between gap-3 py-2 text-sm">
											{name}
											<span className="shrink-0 text-xs text-muted-foreground">{stock}</span>
										</div>
									)}
								</li>
							);
						})}
					</ul>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<span className="text-xs text-muted-foreground">{t("prices")}</span>
						{addButton}
					</div>
				</>
			)}
			<div role="status" aria-live="polite">
				{result && (
					<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary px-3 py-2 text-sm">
						<span>
							{result.added > 0 && t("addedCount", { count: result.added })}{" "}
							{result.failed
								? t("failed")
								: result.skipped > 0
									? t("skipped", { count: result.skipped })
									: null}
						</span>
						{(result.added > 0 || result.failed) && (
							<button type="button" onClick={openCart} className="font-semibold underline underline-offset-4">
								{t("viewCart")}
							</button>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
