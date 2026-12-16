"use server";

import { refresh } from "next/cache";
import { BuyAgainAddDocument } from "@/gql/graphql";
import { getCurrentUserOrders } from "@/lib/account/get-orders";
import * as Checkout from "@/lib/checkout";
import { planReorder, reorderItems } from "@/lib/custom/buy-again";
import { mutate } from "@/lib/saleor";

export async function buyAgain(input: {
	orderId: string;
	channel: string;
	locale: string;
	after?: string;
	selected?: string[];
}) {
	const failed = { added: 0, skipped: 0, failed: true };
	const result = await getCurrentUserOrders(input.locale, 10, input.after);
	if (!result.ok || result.partialErrors?.length) return failed;
	const order = result.data.me?.orders?.edges.find(({ node }) => node.id === input.orderId)?.node;
	if (!order || order.channel.slug !== input.channel) return failed;

	const items = reorderItems(order, input.channel).filter(
		(item) => !input.selected || input.selected.includes(item.id),
	);
	const requested = items.reduce((sum, item) => sum + item.requested, 0);
	if (!items.some((item) => item.available)) return { added: 0, skipped: requested, failed: false };

	const cartId = await Checkout.getIdFromCookies(input.channel);
	const cart = cartId
		? await Checkout.find(cartId, input.locale)
		: await Checkout.findOrCreate({ channel: input.channel, localeSlug: input.locale });
	if (!cart) return failed;
	let added = 0;
	let skipped = requested;
	let uncertain = false;
	for (const [variantId, quantity] of planReorder(items, cart.lines)) {
		const write = await mutate(BuyAgainAddDocument, {
			variables: { id: cart.id, line: { variantId, quantity } },
		});
		if (!write.ok || !write.data.checkoutLinesAdd) {
			uncertain = true;
			break;
		}
		const { checkout, errors } = write.data.checkoutLinesAdd;
		if (!errors.length && checkout) {
			added += quantity;
			skipped -= quantity;
		} else if (
			!errors.every(({ code }) =>
				[
					"INSUFFICIENT_STOCK",
					"PRODUCT_UNAVAILABLE_FOR_PURCHASE",
					"PRODUCT_NOT_PUBLISHED",
					"UNAVAILABLE_VARIANT_IN_CHANNEL",
					"QUANTITY_GREATER_THAN_LIMIT",
				].includes(code),
			)
		) {
			uncertain = true;
			break;
		}
	}
	if (added || uncertain) {
		if (!cartId) await Checkout.saveIdToCookie(input.channel, cart.id);
		refresh();
	}
	return { added, skipped, failed: uncertain };
}
