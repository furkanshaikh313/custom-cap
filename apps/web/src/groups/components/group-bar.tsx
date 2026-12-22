"use client";

import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { leaveGroup, openGroupPath } from "../navigation";
import { findGroup } from "../tree";

/** Shows which group is open, with the way back out. */
export function GroupBar() {
	const editor = useEditor();
	const path = useEditor((e) => e.scenes.getGroupPath());
	const scene = useEditor((e) =>
		e.scenes.getActiveSceneOrNull() ? e.scenes.getRootScene() : null,
	);
	if (path.length === 0 || !scene) return null;

	const steps = [{ name: scene.name, path: path.slice(0, 0) }];
	let { tracks } = scene;
	for (let depth = 0; depth < path.length; depth++) {
		const group = findGroup({ tracks, elementId: path[depth] });
		if (!group) break;
		steps.push({ name: group.name, path: path.slice(0, depth + 1) });
		tracks = group.group.tracks;
	}

	return (
		<nav
			className="bg-accent flex shrink-0 items-center gap-1 border-b px-2 py-1 text-xs"
			aria-label="Open group"
		>
			<Button
				variant="text"
				size="sm"
				className="h-6 gap-1 px-2"
				onClick={() => leaveGroup({ editor })}
			>
				<HugeiconsIcon icon={ArrowLeft01Icon} size={14} />
				Leave group
			</Button>
			{steps.map((step, index) => {
				const isCurrent = index === steps.length - 1;
				return (
					<span key={step.path.join("/")} className="flex items-center gap-1">
						<span className="text-muted-foreground">/</span>
						<button
							type="button"
							className={
								isCurrent
									? "max-w-40 truncate font-medium"
									: "text-muted-foreground hover:text-foreground max-w-40 truncate"
							}
							aria-current={isCurrent ? "location" : undefined}
							disabled={isCurrent}
							onClick={() => openGroupPath({ editor, path: step.path })}
						>
							{step.name}
						</button>
					</span>
				);
			})}
		</nav>
	);
}
