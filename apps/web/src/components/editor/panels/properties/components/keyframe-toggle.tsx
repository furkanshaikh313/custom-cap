import { Button } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	ArrowLeft01Icon,
	ArrowRight01Icon,
	KeyframeIcon,
} from "@hugeicons/core-free-icons";
import type { KeyframeRowNavigation } from "@/keyframes/components/keyframe-navigator";
import { cn } from "@/utils/ui";

export function KeyframeToggle({
	isActive,
	isDisabled = false,
	title,
	onToggle,
	navigation,
}: {
	isActive: boolean;
	isDisabled?: boolean;
	title: string;
	onToggle: () => void;
	/** Per-property ‹ › arrows (CapCut puts them beside every diamond). */
	navigation?: KeyframeRowNavigation;
}) {
	const toggle = (
		<Button
			variant="text"
			aria-pressed={isActive}
			disabled={isDisabled}
			title={title}
			onClick={onToggle}
			data-keyframe-row="toggle"
			className="[&>svg]:size-3.5 mb-0.5"
		>
			<HugeiconsIcon
				icon={KeyframeIcon}
				className={cn(isActive && "text-primary fill-primary")}
			/>
		</Button>
	);
	if (!navigation) return toggle;
	const arrowClass =
		"mb-0.5 h-4 w-3 p-0 [&>svg]:size-3 disabled:opacity-30";
	return (
		<span className="flex items-center" data-keyframe-row-nav>
			<Button
				variant="text"
				title="Previous keyframe"
				disabled={!navigation.canPrevious}
				onClick={navigation.onPrevious}
				data-keyframe-row="previous"
				className={arrowClass}
			>
				<HugeiconsIcon icon={ArrowLeft01Icon} />
			</Button>
			{toggle}
			<Button
				variant="text"
				title="Next keyframe"
				disabled={!navigation.canNext}
				onClick={navigation.onNext}
				data-keyframe-row="next"
				className={arrowClass}
			>
				<HugeiconsIcon icon={ArrowRight01Icon} />
			</Button>
		</span>
	);
}
