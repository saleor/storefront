import { cn } from "@/lib/utils";

/**
 * "Apparel → T-shirts": muted ancestors, then the category. A long chain truncates its
 * ancestors and keeps the category name whole. The arrow is hidden from screen readers,
 * which hear "Apparel, T-shirts".
 */
export function CategoryPath({
	path = [],
	name,
	className,
}: {
	path?: readonly string[];
	name: string;
	className?: string;
}) {
	return (
		<span className={cn("flex min-w-0 items-baseline", className)}>
			{path.length > 0 && (
				<span className="truncate text-muted-foreground">
					{path.map((ancestor) => (
						<span key={ancestor}>
							{ancestor}
							<span aria-hidden="true" className="mx-1">
								→
							</span>
							<span className="sr-only">, </span>
						</span>
					))}
				</span>
			)}
			<span className="shrink-0">{name}</span>
		</span>
	);
}
