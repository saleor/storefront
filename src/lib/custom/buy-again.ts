import { type BuyAgainOrderFragment } from "@/gql/graphql";

export function reorderItems(order: BuyAgainOrderFragment, channel: string) {
	return order.lines.map(({ id, productName, variantName, quantity, variant }) => ({
		id,
		name: productName,
		option: variantName && variantName !== variant?.id ? variantName : "",
		variantId: variant?.id ?? null,
		requested: quantity,
		available:
			channel === order.channel.slug && variant?.product.isAvailableForPurchase
				? Math.min(quantity, variant.quantityAvailable ?? quantity)
				: 0,
		limit: variant?.quantityAvailable,
	}));
}

export type ReorderItem = ReturnType<typeof reorderItems>[number];

export function planReorder(items: ReorderItem[], cart: { variant: { id: string }; quantity: number }[]) {
	const quantities = new Map<string, number>();
	for (const { variant, quantity } of cart) {
		quantities.set(variant.id, (quantities.get(variant.id) ?? 0) + quantity);
	}
	const additions = new Map<string, number>();
	for (const { variantId, available, limit } of items) {
		if (!variantId || !available) continue;
		const inCart = quantities.get(variantId) ?? 0;
		const quantity = Math.min(available, Math.max(0, (limit ?? Infinity) - inCart));
		if (!quantity) continue;
		quantities.set(variantId, inCart + quantity);
		additions.set(variantId, (additions.get(variantId) ?? 0) + quantity);
	}
	return additions;
}
