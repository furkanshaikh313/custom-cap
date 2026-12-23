import { z } from "zod";
import { openGroupPath } from "@/groups/navigation";
import {
	CommandError,
	defineCommand,
	type CommandContext,
	type EditorCommand,
	type FileAnswer,
} from "./command";
import { catalogCommands } from "./commands/catalog";
import { contentCommands } from "./commands/content";
import { elementCommands } from "./commands/elements";
import { lookCommands } from "./commands/look";
import { motionCommands } from "./commands/motion";
import { outputCommands } from "./commands/output";
import { projectCommands } from "./commands/project";
import { timelineCommands } from "./commands/timeline";
import type { CommandCall } from "./protocol";
import { resolveReferences } from "./references";

const listCommand = defineCommand({
	name: "commands.list",
	description: "Every command with what it takes, as JSON Schema.",
	params: z.strictObject({}),
	isGlobal: true,
	run: () => ({
		commands: commands.map((command) => ({
			name: command.name,
			description: command.description,
			...(command.takesFile ? { takesFile: true } : {}),
			...(command.isStandalone ? { notInBatch: true } : {}),
			params: z.toJSONSchema(command.params, { io: "input" }),
		})),
	}),
});

const commands: EditorCommand[] = [
	listCommand,
	...projectCommands,
	...timelineCommands,
	...elementCommands,
	...lookCommands,
	...motionCommands,
	...contentCommands,
	...catalogCommands,
	...outputCommands,
];
const commandsByName = new Map(commands.map((command) => [command.name, command]));

function findCommand(name: string): EditorCommand {
	const command = commandsByName.get(name);
	if (command) return command;
	throw new CommandError(
		`There is no command "${name}". commands.list lists them.`,
	);
}

async function runCall({
	call,
	answers,
	context,
}: {
	call: CommandCall;
	answers: readonly unknown[];
	context: CommandContext;
}): Promise<unknown> {
	const command = findCommand(call.command);
	if (!command.isGlobal && !context.editor.project.getActiveOrNull()) {
		throw new CommandError(
			"No project is open. Use project.list and project.open, or project.create.",
		);
	}
	if (command.takesFile && !context.file) {
		throw new CommandError(
			`${command.name} needs a file. Send it to /api/editor/upload?command=${command.name}&name=<file name>.`,
		);
	}
	const params = command.params.safeParse(
		resolveReferences({ value: call.params ?? {}, answers }),
	);
	if (!params.success) throw new CommandError(z.prettifyError(params.error));
	return command.run(context, params.data as never);
}

/** Runs calls in order, as one undo step. If one fails, none of them happened. */
export async function runCalls({
	calls,
	isBatch,
	context,
}: {
	calls: readonly CommandCall[];
	isBatch: boolean;
	context: CommandContext;
}): Promise<unknown | FileAnswer> {
	const { editor } = context;
	if (!isBatch && findCommand(calls[0].command).isStandalone) {
		return runCall({ call: calls[0], answers: [], context });
	}
	for (const [index, { command }] of calls.entries()) {
		if (isBatch && findCommand(command).isStandalone) {
			throw new CommandError(`${index}: ${command} can't be part of a batch`);
		}
	}
	const groupPath = editor.scenes.getGroupPath();
	try {
		return await editor.command.transaction(async () => {
			const answers: unknown[] = [];
			for (const [index, call] of calls.entries()) {
				context.signal.throwIfAborted();
				try {
					answers.push(await runCall({ call, answers, context }));
				} catch (error) {
					if (!isBatch || !(error instanceof Error)) throw error;
					throw new CommandError(
						`${index}: ${call.command}: ${error.message} (nothing in this batch was done)`,
						{ cause: error },
					);
				}
			}
			return isBatch ? answers : answers[0];
		});
	} catch (error) {
		openGroupPath({ editor, path: groupPath });
		throw error;
	}
}
