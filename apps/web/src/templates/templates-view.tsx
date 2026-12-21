"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	ArrowLeft01Icon,
	FavouriteIcon,
	Image01Icon,
	Video01Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEditor } from "@/editor/use-editor";
import { loadFonts } from "@/fonts/google-fonts";
import { getTextStylePreset } from "@/text/presets";
import { cn } from "@/utils/ui";
import type { MediaAsset } from "@/media/types";
import { TEMPLATES, TEMPLATE_CATEGORIES } from "./catalog";
import { applyTemplate, type SlotChoice } from "./apply";
import { templateDuration, type TemplateDefinition } from "./types";

const FAVOURITES_KEY = "opencut.template-favourites";

function readFavourites(): string[] {
	try {
		const raw = localStorage.getItem(FAVOURITES_KEY);
		const parsed = raw ? JSON.parse(raw) : [];
		return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
	} catch {
		return [];
	}
}

function useFavourites() {
	const [favourites, setFavourites] = useState<string[]>([]);
	useEffect(() => setFavourites(readFavourites()), []);
	const toggle = (id: string) => {
		setFavourites((current) => {
			const next = current.includes(id)
				? current.filter((item) => item !== id)
				: [id, ...current];
			localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
			return next;
		});
	};
	return { favourites, toggle };
}

function formatSeconds(seconds: number): string {
	const whole = Math.round(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

const ASPECT_RATIO: Record<TemplateDefinition["aspect"], number> = {
	"16:9": 16 / 9,
	"9:16": 9 / 16,
	"1:1": 1,
};

/** Card artwork: the template's palette, its first title in its own style, and its cut rhythm. */
function TemplateArt({
	template,
	className,
	aspectRatio,
}: {
	template: TemplateDefinition;
	className?: string;
	aspectRatio: number;
}) {
	const title = template.texts[0];
	const style = title ? getTextStylePreset(title.style) : undefined;
	const total = templateDuration(template);
	const params = style?.params ?? {};
	const shadow =
		params["shadow.enabled"] === true
			? `${params["shadow.offsetX"] ?? 4}px ${params["shadow.offsetY"] ?? 4}px ${(params["shadow.blur"] as number | undefined) ?? 8}px ${params["shadow.color"] ?? "#000"}`
			: undefined;
	const stroke =
		params["stroke.enabled"] === true
			? `1.5px ${params["stroke.color"] ?? "#000"}`
			: undefined;
	return (
		<div
			className={cn("relative flex items-center justify-center overflow-hidden rounded-md", className)}
			style={{
				aspectRatio,
				backgroundImage: `linear-gradient(135deg, ${template.palette[0]}, ${template.palette[1]})`,
			}}
		>
			{title && (
				<span
					className="px-1 text-center leading-tight"
					style={{
						fontFamily: (params.fontFamily as string | undefined) ?? "inherit",
						fontWeight: (params.fontWeight as string | undefined) ?? "normal",
						fontStyle: (params.fontStyle as string | undefined) ?? "normal",
						color: (params.color as string | undefined) ?? "#fff",
						fontSize: 13,
						textShadow: shadow,
						WebkitTextStroke: stroke,
						background:
							params["background.enabled"] === true
								? (params["background.color"] as string)
								: undefined,
						borderRadius: params["background.enabled"] === true ? 4 : undefined,
						padding: params["background.enabled"] === true ? "0 4px" : undefined,
					}}
				>
					{title.text}
				</span>
			)}
			<div className="absolute inset-x-1 bottom-1 flex h-1 gap-px">
				{template.slots.map((slot, index) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: slots have no id
						key={index}
						className="h-full rounded-[1px] bg-white/70"
						style={{ flexGrow: slot.duration / total }}
					/>
				))}
			</div>
		</div>
	);
}

function TemplateCard({
	template,
	favourite,
	onToggleFavourite,
	onOpen,
}: {
	template: TemplateDefinition;
	favourite: boolean;
	onToggleFavourite: () => void;
	onOpen: () => void;
}) {
	return (
		<div className="group relative flex flex-col gap-1" data-template-card={template.id}>
			<button type="button" onClick={onOpen} className="text-left">
				{/* Cards share one frame so the grid stays even; the detail view shows the real shape. */}
				<TemplateArt template={template} className="w-full" aspectRatio={4 / 5} />
			</button>
			<button
				type="button"
				aria-label={favourite ? "Remove from favourites" : "Add to favourites"}
				onClick={onToggleFavourite}
				className={cn(
					"absolute top-1 right-1 rounded-full bg-black/40 p-1 text-white",
					favourite ? "opacity-100" : "opacity-0 group-hover:opacity-100",
				)}
			>
				<HugeiconsIcon
					icon={FavouriteIcon}
					className={cn("size-3", favourite && "fill-current text-rose-400")}
				/>
			</button>
			<button type="button" onClick={onOpen} className="flex flex-col text-left">
				<span className="truncate text-xs">{template.name}</span>
				<span className="text-muted-foreground text-[10px]">
					{formatSeconds(templateDuration(template))} · {template.slots.length} clips · {template.aspect}
				</span>
			</button>
		</div>
	);
}

function TemplateGrid({
	templates,
	favourites,
	onToggleFavourite,
	onOpen,
}: {
	templates: TemplateDefinition[];
	favourites: string[];
	onToggleFavourite: (id: string) => void;
	onOpen: (template: TemplateDefinition) => void;
}) {
	return (
		<div className="grid grid-cols-2 gap-2">
			{templates.map((template) => (
				<TemplateCard
					key={template.id}
					template={template}
					favourite={favourites.includes(template.id)}
					onToggleFavourite={() => onToggleFavourite(template.id)}
					onOpen={() => onOpen(template)}
				/>
			))}
		</div>
	);
}

function choiceLabel(choice: SlotChoice): { name: string; isVideo: boolean } {
	if (choice.kind === "file") {
		return { name: choice.file.name, isVideo: choice.file.type.startsWith("video/") };
	}
	return { name: choice.asset.name, isVideo: choice.asset.type === "video" };
}

function choiceSeconds(choice: SlotChoice | null, files: Map<File, number>): number | undefined {
	if (!choice) return undefined;
	if (choice.kind === "asset") {
		return choice.asset.type === "video" ? choice.asset.duration : undefined;
	}
	return files.get(choice.file);
}

/** Reads a video file's length in the browser so short clips can be flagged before applying. */
function probeVideoSeconds(file: File): Promise<number | undefined> {
	return new Promise((resolve) => {
		const video = document.createElement("video");
		const url = URL.createObjectURL(file);
		video.preload = "metadata";
		video.onloadedmetadata = () => {
			URL.revokeObjectURL(url);
			resolve(Number.isFinite(video.duration) ? video.duration : undefined);
		};
		video.onerror = () => {
			URL.revokeObjectURL(url);
			resolve(undefined);
		};
		video.src = url;
	});
}

function TemplateDetail({
	template,
	onBack,
}: {
	template: TemplateDefinition;
	onBack: () => void;
}) {
	const editor = useEditor();
	const projectMedia = useEditor((e) => e.media.getAssets());
	const [choices, setChoices] = useState<Array<SlotChoice | null>>(() =>
		template.slots.map(() => null),
	);
	const [texts, setTexts] = useState<string[]>(() => template.texts.map((text) => text.text));
	const [videoSeconds, setVideoSeconds] = useState<Map<File, number>>(new Map());
	const [applying, setApplying] = useState(false);
	const [pickingSlot, setPickingSlot] = useState<number | null>(null);
	const fillInput = useRef<HTMLInputElement>(null);
	const slotInput = useRef<HTMLInputElement>(null);

	const usableProjectMedia = useMemo(
		() => projectMedia.filter((asset: MediaAsset) => asset.type === "video" || asset.type === "image"),
		[projectMedia],
	);

	const probe = async (files: File[]) => {
		const entries = await Promise.all(
			files
				.filter((file) => file.type.startsWith("video/"))
				.map(async (file) => [file, await probeVideoSeconds(file)] as const),
		);
		setVideoSeconds((current) => {
			const next = new Map(current);
			for (const [file, seconds] of entries) if (seconds !== undefined) next.set(file, seconds);
			return next;
		});
	};

	const fillEmptySlots = (files: File[]) => {
		void probe(files);
		setChoices((current) => {
			const next = [...current];
			let fileIndex = 0;
			for (let slot = 0; slot < next.length && fileIndex < files.length; slot++) {
				if (!next[slot]) next[slot] = { kind: "file", file: files[fileIndex++] };
			}
			return next;
		});
	};

	const setSlot = (slot: number, choice: SlotChoice | null) => {
		if (choice?.kind === "file") void probe([choice.file]);
		setChoices((current) => current.map((item, index) => (index === slot ? choice : item)));
	};

	const filled = choices.filter(Boolean).length;

	const handleApply = async () => {
		setApplying(true);
		try {
			const families = template.texts
				.map((text) => getTextStylePreset(text.style)?.params.fontFamily)
				.filter((family): family is string => typeof family === "string");
			await loadFonts({ families: [...new Set(families)] });
			const result = await applyTemplate({
				editor,
				template,
				choices,
				textOverrides: texts,
			});
			toast.success(`Added "${template.name}"`, {
				description:
					result.shortSlots.length > 0
						? `Clip ${result.shortSlots.map((slot) => slot + 1).join(", ")} is shorter than its slot, so it ends early.`
						: undefined,
			});
			onBack();
		} catch (error) {
			console.error("Template failed:", error);
			toast.error("Couldn't use this template", {
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setApplying(false);
		}
	};

	return (
		<div className="flex h-full flex-col" data-template-detail={template.id}>
			<div className="flex items-center gap-1 border-b px-2 py-1.5">
				<Button variant="ghost" size="icon" className="size-6" onClick={onBack} aria-label="Back">
					<HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />
				</Button>
				<span className="truncate text-sm font-medium">{template.name}</span>
			</div>
			<div className="flex-1 overflow-y-auto p-2">
				<TemplateArt
					template={template}
					className="mx-auto mb-2 max-h-40"
					aspectRatio={ASPECT_RATIO[template.aspect]}
				/>
				<p className="text-muted-foreground mb-3 text-xs">
					{template.description} {formatSeconds(templateDuration(template))}, {template.aspect}.
				</p>

				<div className="mb-1 flex items-center justify-between">
					<span className="text-xs font-medium">
						Media {filled}/{template.slots.length}
					</span>
					<Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => fillInput.current?.click()}>
						Add media
					</Button>
				</div>
				<input
					ref={fillInput}
					type="file"
					accept="image/*,video/*"
					multiple
					hidden
					data-template-files
					onChange={(event) => {
						fillEmptySlots(Array.from(event.target.files ?? []));
						event.target.value = "";
					}}
				/>
				<input
					ref={slotInput}
					type="file"
					accept="image/*,video/*"
					hidden
					onChange={(event) => {
						const file = event.target.files?.[0];
						if (file && pickingSlot !== null) setSlot(pickingSlot, { kind: "file", file });
						event.target.value = "";
						setPickingSlot(null);
					}}
				/>
				<ol className="mb-3 flex flex-col gap-1">
					{template.slots.map((slot, index) => {
						const choice = choices[index];
						const label = choice ? choiceLabel(choice) : null;
						const seconds = choiceSeconds(choice, videoSeconds);
						const short = seconds !== undefined && seconds + 0.01 < slot.duration;
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: slots have no id
								key={index}
								data-template-slot={index}
								className="flex items-center gap-2 rounded border px-2 py-1 text-xs"
							>
								<span className="text-muted-foreground w-4 shrink-0">{index + 1}</span>
								{label && (
									<HugeiconsIcon icon={label.isVideo ? Video01Icon : Image01Icon} className="size-3 shrink-0" />
								)}
								<span className={cn("min-w-0 flex-1 truncate", !label && "text-muted-foreground")}>
									{label ? label.name : "Empty"}
								</span>
								<span className={cn("shrink-0", short ? "text-amber-500" : "text-muted-foreground")}>
									{slot.duration}s{short ? " (clip shorter)" : ""}
								</span>
								<select
									aria-label={`Media for clip ${index + 1}`}
									className="bg-background h-5 max-w-16 shrink-0 rounded border text-[10px]"
									value=""
									onChange={(event) => {
										const value = event.target.value;
										if (value === "__device") {
											setPickingSlot(index);
											slotInput.current?.click();
										} else if (value === "__clear") {
											setSlot(index, null);
										} else {
											const asset = usableProjectMedia.find((item: MediaAsset) => item.id === value);
											if (asset) setSlot(index, { kind: "asset", asset });
										}
									}}
								>
									<option value="">{label ? "Replace" : "Pick"}</option>
									<option value="__device">From device…</option>
									{usableProjectMedia.map((asset: MediaAsset) => (
										<option key={asset.id} value={asset.id}>
											{asset.name}
										</option>
									))}
									{label && <option value="__clear">Clear</option>}
								</select>
							</li>
						);
					})}
				</ol>

				{template.texts.length > 0 && (
					<div className="mb-3 flex flex-col gap-1">
						<span className="text-xs font-medium">Text</span>
						{template.texts.map((text, index) => (
							<Input
								// biome-ignore lint/suspicious/noArrayIndexKey: text slots have no id
								key={index}
								size="sm"
								value={texts[index]}
								data-template-text={index}
								onChange={(event) =>
									setTexts((current) =>
										current.map((value, i) => (i === index ? event.target.value : value)),
									)
								}
							/>
						))}
					</div>
				)}
			</div>
			<div className="border-t p-2">
				<Button
					className="w-full"
					size="sm"
					disabled={applying || filled === 0}
					onClick={handleApply}
					data-template-use
				>
					{applying ? "Adding…" : filled === 0 ? "Add media to use" : "Use template"}
				</Button>
			</div>
		</div>
	);
}

export function TemplatesView() {
	const [section, setSection] = useState<"templates" | "favourites">("templates");
	const [category, setCategory] = useState<string>("All");
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState<TemplateDefinition | null>(null);
	const { favourites, toggle } = useFavourites();

	const visible = useMemo(() => {
		const words = query.trim().toLowerCase();
		const pool =
			section === "favourites"
				? favourites
						.map((id) => TEMPLATES.find((template) => template.id === id))
						.filter((template): template is TemplateDefinition => Boolean(template))
				: TEMPLATES.filter((template) => category === "All" || template.category === category);
		if (!words) return pool;
		return pool.filter((template) =>
			`${template.name} ${template.category} ${template.description}`.toLowerCase().includes(words),
		);
	}, [section, category, query, favourites]);

	if (open) return <TemplateDetail template={open} onBack={() => setOpen(null)} />;

	return (
		<div className="flex h-full min-h-0 flex-col" data-templates-view>
			<nav className="flex shrink-0 gap-1 border-b px-2 py-1.5">
				{(["templates", "favourites"] as const).map((key) => (
					<button
						key={key}
						type="button"
						data-template-section={key}
						onClick={() => setSection(key)}
						className={cn(
							"rounded-md px-2 py-1 text-xs",
							section === key ? "bg-accent text-primary" : "text-muted-foreground hover:text-foreground",
						)}
					>
						{key === "templates" ? "Templates" : "Favorites"}
					</button>
				))}
			</nav>
			<div className="flex shrink-0 flex-col gap-2 p-2">
				<Input
					size="sm"
					placeholder="Search templates"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				{section === "templates" && (
					<div className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
						{["All", ...TEMPLATE_CATEGORIES].map((name) => (
							<button
								key={name}
								type="button"
								data-template-category={name}
								onClick={() => setCategory(name)}
								className={cn(
									"shrink-0 rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap",
									category === name ? "border-primary text-primary" : "text-muted-foreground",
								)}
							>
								{name}
							</button>
						))}
					</div>
				)}
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
				{visible.length === 0 ? (
					<p className="text-muted-foreground py-6 text-center text-xs">
						{section === "favourites"
							? "Tap the heart on a template to save it here."
							: "No templates match."}
					</p>
				) : (
					<TemplateGrid
						templates={visible}
						favourites={favourites}
						onToggleFavourite={toggle}
						onOpen={setOpen}
					/>
				)}
			</div>
		</div>
	);
}
