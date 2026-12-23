/** What travels between the server and the editor's tab. */

export interface CommandCall {
	command: string;
	params?: unknown;
}

export interface EditorRequest {
	/** Several calls are one undo step. */
	calls: CommandCall[];
	isBatch: boolean;
	/** Set when a file came with the request. */
	upload?: { id: string; name: string };
}

export type TabMessage =
	| ({ type: "request"; id: string } & EditorRequest)
	| { type: "cancel"; id: string }
	/** Another tab took over. */
	| { type: "replaced" };

/** Headers of the tab's answer. */
export const STATUS_HEADER = "x-editor-status";
export const FILE_NAME_HEADER = "x-editor-file-name";
