"use client";

import { useEffect, useState } from "react";
import { PlugSocketIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/utils/ui";
import { editorApiLink } from "../link";
import { useEditorApiStore, type Activity, type LinkStatus } from "../store";
import { useEditorApiLink } from "./use-editor-api-link";

const STATUS_LABELS: Record<LinkStatus, string> = {
	off: "Off",
	connecting: "Connecting…",
	connected: "On. Programs on this computer can edit with you.",
	replaced: "Another tab is connected now.",
};

/** Turns the editor API on and off, and shows what comes in through it. */
export function EditorApiButton() {
	useEditorApiLink();
	const [isAvailable, setIsAvailable] = useState(false);
	const { isOn, status, activities, setIsOn } = useEditorApiStore();
	const isBusy = activities.some((activity) => activity.status === "running");

	useEffect(() => {
		let isGone = false;
		fetch("/api/editor/tab", { method: "HEAD" })
			.then(({ ok }) => {
				if (!isGone) setIsAvailable(ok);
			})
			.catch(() => {});
		return () => {
			isGone = true;
		};
	}, []);

	if (!isAvailable) return null;

	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					size="icon"
					variant="ghost"
					className="relative size-8"
					title="Editor API"
				>
					<HugeiconsIcon icon={PlugSocketIcon} className="!size-[1.1rem]" />
					{status !== "off" && (
						<span
							className={cn(
								"absolute right-1 top-1 size-2 rounded-full",
								status === "connected" ? "bg-green-500" : "bg-amber-500",
								isBusy && "animate-pulse",
							)}
						/>
					)}
					<span className="sr-only">Editor API: {STATUS_LABELS[status]}</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="flex w-80 flex-col gap-3 p-4">
				<div className="flex items-center justify-between gap-3">
					<Label htmlFor="editor-api-switch">Editor API</Label>
					<Switch
						id="editor-api-switch"
						className="data-[state=unchecked]:bg-foreground/25"
						checked={isOn}
						onCheckedChange={setIsOn}
					/>
				</div>
				<p className="text-muted-foreground text-xs" role="status">
					{STATUS_LABELS[status]}
				</p>
				{status === "replaced" && (
					<Button
						size="sm"
						variant="outline"
						onClick={() => editorApiLink.connect()}
					>
						Use this tab instead
					</Button>
				)}
				{!isOn && (
					<p className="text-muted-foreground text-xs">
						Lets programs on this computer, such as an AI assistant, work on the
						open project. You see every change as it happens and can undo it.
					</p>
				)}
				{activities.length > 0 && (
					<ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto text-xs">
						{activities.map((activity) => (
							<ActivityRow key={activity.id} activity={activity} />
						))}
					</ul>
				)}
			</PopoverContent>
		</Popover>
	);
}

function ActivityRow({ activity }: { activity: Activity }) {
	const [first, ...rest] = activity.commands;
	return (
		<li title={[...activity.commands, activity.error].filter(Boolean).join("\n")}>
			<span
				className={cn(
					"font-mono",
					activity.status === "failed" && "text-destructive",
					activity.status === "running" && "animate-pulse",
				)}
			>
				{first}
			</span>
			{rest.length > 0 && (
				<span className="text-muted-foreground"> and {rest.length} more</span>
			)}
			{activity.error && (
				<p className="text-muted-foreground line-clamp-2">{activity.error}</p>
			)}
		</li>
	);
}
