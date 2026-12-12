import { cn } from "@/lib/utils";

interface GalleryProgressDotsProps {
	count: number;
	activeIndex: number;
	onSelect?: (index: number) => void;
	getAriaLabel: (index: number) => string;
	className?: string;
}

/**
 * Pill-style gallery position indicators — active dot expands horizontally.
 * Shared by PDP galleries and the fullscreen image viewer.
 */
export function GalleryProgressDots({
	count,
	activeIndex,
	onSelect,
	getAriaLabel,
	className,
}: GalleryProgressDotsProps) {
	if (count <= 1) return null;

	return (
		<div className={cn("flex items-center justify-center", className)} role="group">
			{Array.from({ length: count }).map((_, index) => {
				const isActive = activeIndex === index;

				return (
					// The visible pill stays small; the button around it is a 24px hit area so
					// adjacent dots meet WCAG 2.5.8 Target Size (Minimum).
					<button
						key={index}
						type="button"
						onClick={onSelect ? () => onSelect(index) : undefined}
						disabled={!onSelect}
						aria-label={getAriaLabel(index + 1)}
						aria-current={isActive ? "true" : undefined}
						className={cn(
							"group/dot flex h-6 min-w-6 items-center justify-center rounded-full",
							"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
							!onSelect && "cursor-default",
						)}
					>
						<span
							aria-hidden="true"
							className={cn(
								"h-2 rounded-full transition-all",
								isActive ? "w-5 bg-foreground" : "w-2 bg-border",
								onSelect && !isActive && "group-hover/dot:bg-muted-foreground",
							)}
						/>
					</button>
				);
			})}
		</div>
	);
}
