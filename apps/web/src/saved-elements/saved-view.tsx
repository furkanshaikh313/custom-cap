"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Delete02Icon,
	Edit03Icon,
	HeadphonesIcon,
	PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { formatTimecode } from "opencut-wasm";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEditor } from "@/editor/use-editor";
import { insertSavedElement, saveElements } from "./actions";
import { savedElements } from "./library";
import type { SavedElement } from "./types";

const NONE: SavedElement[] = [];
const subscribe = (listener: () => void) => savedElements.subscribe(listener);
const getAll = () => savedElements.getAll();

export function SavedView() {
	const editor = useEditor();
	const selected = useEditor((e) => e.selection.getSelectedElements());
	const elements = useSyncExternalStore(subscribe, getAll, () => NONE);
	const [isSaving, setIsSaving] = useState(false);
	useEffect(() => {
		void savedElements.load();
	}, []);

	const handleSave = async () => {
		setIsSaving(true);
		await saveElements({ editor, elements: selected });
		setIsSaving(false);
	};

	return (
		<PanelView
			title="Saved"
			actions={
				<Button
					variant="outline"
					size="sm"
					disabled={selected.length === 0 || isSaving}
					onClick={handleSave}
				>
					{isSaving ? "Saving…" : "Save selected"}
				</Button>
			}
		>
			{elements.length === 0 ? (
				<p className="text-muted-foreground px-2 py-6 text-center text-xs">
					Select layers on the timeline and save them here to use them again in
					any project.
				</p>
			) : (
				<div className="grid grid-cols-2 gap-2 pb-2">
					{elements.map((saved) => (
						<SavedCard key={saved.id} saved={saved} />
					))}
				</div>
			)}
		</PanelView>
	);
}

function SavedCard({ saved }: { saved: SavedElement }) {
	const editor = useEditor();
	const [isAdding, setIsAdding] = useState(false);
	const [draftName, setDraftName] = useState<string | null>(null);

	const handleAdd = async () => {
		if (isAdding) return;
		setIsAdding(true);
		await insertSavedElement({ editor, saved });
		setIsAdding(false);
	};

	const handleRename = async () => {
		const name = draftName?.trim();
		setDraftName(null);
		if (!name || name === saved.name) return;
		try {
			await savedElements.rename({ id: saved.id, name });
		} catch {
			toast.error("Couldn't rename this");
		}
	};

	const handleDelete = async () => {
		try {
			await savedElements.remove({ id: saved.id });
			toast.success(`Deleted "${saved.name}"`, {
				action: {
					label: "Undo",
					onClick: () => void savedElements.restore(saved),
				},
			});
		} catch {
			toast.error("Couldn't delete this");
		}
	};

	return (
		<div className="group flex flex-col gap-1" data-saved-element={saved.id}>
			<div className="relative">
				<button
					type="button"
					onClick={handleAdd}
					disabled={isAdding}
					aria-label={`Add ${saved.name} to the timeline`}
					className="flex aspect-square w-full cursor-pointer items-center justify-center overflow-hidden rounded-md bg-neutral-700 p-2 text-white disabled:opacity-60"
				>
					{saved.thumbnail ? (
						// biome-ignore lint/performance/noImgElement: a small stored picture
						<img
							src={saved.thumbnail}
							alt=""
							className="max-h-full max-w-full object-contain"
							draggable={false}
						/>
					) : (
						<HugeiconsIcon icon={HeadphonesIcon} className="size-6" />
					)}
				</button>
				<span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">
					{formatTimecode({ time: saved.duration, format: "MM:SS" }) ?? ""}
				</span>
				<HugeiconsIcon
					icon={PlusSignIcon}
					className="pointer-events-none absolute right-1 bottom-1 size-4 rounded bg-black/60 p-0.5 text-white opacity-0 group-hover:opacity-100"
				/>
			</div>
			{draftName === null ? (
				<div className="flex items-center gap-1">
					<span className="min-w-0 flex-1 truncate text-xs">{saved.name}</span>
					<button
						type="button"
						aria-label={`Rename ${saved.name}`}
						className="cursor-pointer opacity-0 group-hover:opacity-60 hover:opacity-100 focus-visible:opacity-100"
						onClick={() => setDraftName(saved.name)}
					>
						<HugeiconsIcon icon={Edit03Icon} className="size-3.5" />
					</button>
					<button
						type="button"
						aria-label={`Delete ${saved.name}`}
						className="cursor-pointer opacity-0 group-hover:opacity-60 hover:opacity-100 focus-visible:opacity-100"
						onClick={handleDelete}
					>
						<HugeiconsIcon icon={Delete02Icon} className="size-3.5" />
					</button>
				</div>
			) : (
				<Input
					size="sm"
					autoFocus
					aria-label="Name"
					value={draftName}
					onChange={(event) => setDraftName(event.target.value)}
					onBlur={handleRename}
					onKeyDown={(event) => {
						if (event.key === "Enter") event.currentTarget.blur();
						if (event.key === "Escape") setDraftName(null);
					}}
				/>
			)}
		</div>
	);
}
