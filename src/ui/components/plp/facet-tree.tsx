"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { FacetValueView } from "@/lib/storefront/contract/listing";

export type TreeTrail = {
	/** Root to the current node. Empty when nothing is selected. */
	chain: FacetValueView[];
	/** Direct children of the current node, or the roots when nothing is selected. */
	children: FacetValueView[];
};

/**
 * Drill-down view of a tree facet: only the branch of the deepest selected node, and that node's
 * children. Siblings and unrelated roots are left out.
 */
export function treeTrail(
	values: readonly FacetValueView[],
	isSelected: (value: FacetValueView) => boolean,
): TreeTrail {
	const byValue = new Map(values.map((value) => [value.value, value]));
	const depth = (value: FacetValueView) => value.value.split(" > ").length;
	const current = values.filter(isSelected).sort((a, b) => depth(b) - depth(a))[0];
	const chain: FacetValueView[] = [];
	for (
		let node: FacetValueView | undefined = current;
		node;
		node = node.parent ? byValue.get(node.parent) : undefined
	) {
		chain.unshift(node);
	}
	return {
		chain,
		children: values.filter((value) => (value.parent ?? null) === (current?.value ?? null)),
	};
}

const itemClass = "flex w-full items-baseline gap-2 py-1 text-left text-sm transition-colors";

/**
 * A tree facet as nested lists. A node with `href` navigates (a category page fixes its own
 * category); any other node becomes the single selection through `onSelect`.
 */
export function FacetTree({
	label,
	values,
	isSelected,
	onSelect,
}: {
	label: string;
	values: readonly FacetValueView[];
	isSelected: (value: FacetValueView) => boolean;
	/** `null` clears the tree's selection. */
	onSelect: (value: FacetValueView | null) => void;
}) {
	const t = useTranslations("plp");
	const { chain, children } = treeTrail(values, isSelected);
	const current = chain.at(-1);
	const canClear = current !== undefined && !current.href;

	const node = (value: FacetValueView) => {
		const isCurrent = value === current;
		// An ancestor's count is narrowed by the selection below it, so it would misstate its size.
		const isAncestor = !isCurrent && chain.includes(value);
		const content = (
			<>
				<span className="flex-1">{value.label}</span>
				{value.count != null && !isAncestor && (
					<span className="text-xs text-muted-foreground">({value.count})</span>
				)}
			</>
		);
		const className = cn(
			itemClass,
			isCurrent ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
		);
		return value.href ? (
			<Link href={value.href} aria-current={isCurrent ? "page" : undefined} className={className}>
				{content}
			</Link>
		) : (
			<button
				type="button"
				onClick={() => onSelect(value)}
				aria-current={isCurrent ? "true" : undefined}
				className={className}
			>
				{content}
			</button>
		);
	};

	const level = (index: number) =>
		index < chain.length ? (
			<ul className={cn(index > 0 && "pl-4")}>
				<li>
					{node(chain[index])}
					{level(index + 1)}
				</li>
			</ul>
		) : children.length > 0 ? (
			<ul className={cn(index > 0 && "pl-4")}>
				{children.map((child) => (
					<li key={child.value}>{node(child)}</li>
				))}
			</ul>
		) : null;

	return (
		<nav aria-label={label}>
			{canClear && (
				<button
					type="button"
					onClick={() => onSelect(null)}
					className={cn(itemClass, "text-muted-foreground hover:text-foreground")}
				>
					{t("allCategories")}
				</button>
			)}
			{level(0)}
		</nav>
	);
}
