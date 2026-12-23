import type { z } from "zod";
import type { EditorCore } from "@/core";

export interface CommandContext {
	editor: EditorCore;
	/** Aborted when whoever asked stops waiting. */
	signal: AbortSignal;
	/** The file that came with the request. */
	file: File | null;
	/** Opens another page of the app. */
	navigate: (path: string) => void;
}

export interface EditorCommand {
	name: string;
	description: string;
	params: z.ZodType;
	/** Needs a file: sent through the upload address. */
	takesFile?: boolean;
	/** Works without an open project. */
	isGlobal?: boolean;
	/** Can't be part of a batch, because undo can't take it back or it answers with a file. */
	isStandalone?: boolean;
	run: (context: CommandContext, params: never) => unknown;
}

/** Keeps `run`'s parameters in step with the schema. */
export function defineCommand<TParams extends z.ZodType>(
	command: Omit<EditorCommand, "params" | "run"> & {
		params: TParams;
		run: (context: CommandContext, params: z.output<TParams>) => unknown;
	},
): EditorCommand {
	return command as EditorCommand;
}

/** Something the caller got wrong. The message is meant for them. */
export class CommandError extends Error {}

/** An answer that is a file instead of JSON. */
export class FileAnswer {
	constructor(
		readonly blob: Blob,
		readonly name: string,
	) {}
}
