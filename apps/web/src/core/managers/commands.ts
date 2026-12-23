import type { EditorCore } from "@/core";
import type { Command, CommandResult } from "@/commands";
import type { EditorSelectionSnapshot } from "@/selection/editor-selection";
import { openGroupPath } from "@/groups/navigation";
import type { GroupPath } from "@/groups/tree";
import { applyRippleAdjustments, computeRippleAdjustments } from "@/ripple";
import type { SceneTracks } from "@/timeline/types";

interface CommandHistoryEntry {
	command: Command;
	previousSelection: EditorSelectionSnapshot;
	selectionOverride?: EditorSelectionSnapshot;
	/** The group that was open, since commands only know the open timeline. */
	groupPath: GroupPath;
	/** The timeline it left behind. Unknown for commands that were only recorded. */
	outcome?: { sceneId: string; tracks: SceneTracks };
}

/** What one undo takes back. Usually a single command. */
type HistoryStep = CommandHistoryEntry[];

export class CommandManager {
	public isRippleEnabled = false;
	private history: HistoryStep[] = [];
	private redoStack: HistoryStep[] = [];
	private reactors: Array<() => void> = [];

	constructor(private editor: EditorCore) {}

	execute({ command }: { command: Command }): Command {
		const beforeTracks = this.isRippleEnabled
			? (this.editor.scenes.getActiveSceneOrNull()?.tracks ?? null)
			: null;
		const previousSelection = this.getSelectionSnapshot();
		const groupPath = this.editor.scenes.getGroupPath();
		const result = command.execute();
		this.applyRippleIfEnabled({ beforeTracks });
		const selectionOverride = this.applySelectionOverride(result);
		this.runReactors();
		this.history.push([
			{
				command,
				previousSelection,
				selectionOverride,
				groupPath,
				outcome: this.getOutcome(),
			},
		]);
		this.redoStack = [];
		return command;
	}

	push({ command }: { command: Command }): void {
		this.history.push([
			{
				command,
				previousSelection: this.getSelectionSnapshot(),
				groupPath: this.editor.scenes.getGroupPath(),
			},
		]);
		this.redoStack = [];
	}

	/**
	 * Makes everything done while `run` is busy a single undo step. If it fails,
	 * what it did so far is taken back.
	 */
	async transaction<T>(run: () => Promise<T>): Promise<T> {
		const last = this.history.at(-1);
		// Undoing or switching projects meanwhile can remove the place it started.
		const takeSteps = (): HistoryStep[] => {
			const start = last ? this.history.indexOf(last) + 1 : 0;
			return last && start === 0 ? [] : this.history.splice(start);
		};
		try {
			const result = await run();
			const steps = takeSteps();
			if (steps.length > 0) this.history.push(steps.flat());
			return result;
		} catch (error) {
			this.undoStep(takeSteps().flat());
			throw error;
		}
	}

	registerReactor(reactor: () => void): void {
		this.reactors.push(reactor);
	}

	undo(): void {
		const step = this.history.pop();
		if (!step) return;
		this.undoStep(step);
		this.redoStack.push(step);
	}

	private undoStep(step: HistoryStep): void {
		for (const entry of [...step].reverse()) {
			openGroupPath({ editor: this.editor, path: entry.groupPath });
			entry.command.undo();
			// Only restore selection for commands that explicitly changed it.
			// Commands without selection intent leave selection untouched,
			// preserving any UI-driven selection changes (clicks, box select)
			// that happened between commands. Commands that remove editor-owned
			// selection targets must declare a selection override to clear stale refs.
			if (entry.selectionOverride !== undefined) {
				this.editor.selection.restoreSnapshot({
					snapshot: entry.previousSelection,
				});
			}
		}
	}

	redo(): void {
		const step = this.redoStack.pop();
		if (!step) return;
		this.history.push(step.map((entry) => this.redoEntry(entry)));
	}

	private redoEntry(entry: CommandHistoryEntry): CommandHistoryEntry {
		openGroupPath({ editor: this.editor, path: entry.groupPath });

		const beforeTracks = this.isRippleEnabled
			? (this.editor.scenes.getActiveSceneOrNull()?.tracks ?? null)
			: null;
		const previousSelection = this.getSelectionSnapshot();
		const result = entry.command.redo();
		this.applyRippleIfEnabled({ beforeTracks });
		const selectionOverride =
			this.restoreOutcome(entry) ?? this.applySelectionOverride(result);
		this.runReactors();

		return { ...entry, previousSelection, selectionOverride };
	}

	canUndo(): boolean {
		return this.history.length > 0;
	}

	canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	clear(): void {
		this.history = [];
		this.redoStack = [];
	}

	private getOutcome(): CommandHistoryEntry["outcome"] {
		const scene = this.editor.scenes.getActiveSceneOrNull();
		return scene ? { sceneId: scene.id, tracks: scene.tracks } : undefined;
	}

	/**
	 * Many commands make up new ids every time they run. The steps after them
	 * need the ones from the first time.
	 */
	private restoreOutcome({
		outcome,
		selectionOverride,
	}: CommandHistoryEntry): EditorSelectionSnapshot | undefined {
		const scene = this.editor.scenes.getActiveSceneOrNull();
		if (!outcome || scene?.id !== outcome.sceneId) return undefined;
		if (scene.tracks !== outcome.tracks) {
			this.editor.timeline.updateTracks(outcome.tracks);
		}
		if (selectionOverride) {
			this.editor.selection.restoreSnapshot({ snapshot: selectionOverride });
		}
		return selectionOverride;
	}

	private getSelectionSnapshot(): EditorSelectionSnapshot {
		return this.editor.selection.getSnapshot();
	}

	private applySelectionOverride(
		result: CommandResult | undefined,
	): EditorSelectionSnapshot | undefined {
		if (!result?.selection) {
			return undefined;
		}
		return this.editor.selection.applySelectionPatch({
			patch: result.selection,
		});
	}

	private runReactors(): void {
		for (const reactor of this.reactors) {
			reactor();
		}
	}

	private applyRippleIfEnabled({
		beforeTracks,
	}: {
		beforeTracks: SceneTracks | null;
	}): void {
		if (!this.isRippleEnabled || !beforeTracks) {
			return;
		}

		const afterTracks = this.editor.scenes.getActiveSceneOrNull()?.tracks;
		if (!afterTracks) {
			return;
		}
		const adjustments = computeRippleAdjustments({
			beforeTracks,
			afterTracks,
		});
		if (adjustments.length === 0) {
			return;
		}

		const tracksWithRipple = applyRippleAdjustments({
			tracks: afterTracks,
			adjustments,
		});
		this.editor.timeline.updateTracks(tracksWithRipple);
	}
}
