import { z } from "zod";
import { fail, refuseProgram } from "@/editor-api/server/access";
import { askTab } from "@/editor-api/server/hub";

export const dynamic = "force-dynamic";

const callSchema = z.strictObject({
	command: z.string(),
	params: z.record(z.string(), z.unknown()).optional(),
});
const bodySchema = z.union([
	callSchema,
	z.strictObject({ batch: z.array(callSchema).min(1).max(500) }),
]);

/** Lists every command with what it takes. */
export async function GET(request: Request) {
	return (
		refuseProgram(request) ??
		askTab({
			request: { calls: [{ command: "commands.list" }], isBatch: false },
			signal: request.signal,
		})
	);
}

/** Runs one command, or a batch that is a single undo step. */
export async function POST(request: Request) {
	const refusal = refuseProgram(request);
	if (refusal) return refusal;
	const body = bodySchema.safeParse(await request.json().catch(() => null));
	if (!body.success) {
		return fail({
			status: 400,
			message:
				'Send {"command": "…", "params": {…}} or {"batch": [{"command": "…", "params": {…}}, …]}',
		});
	}
	const isBatch = "batch" in body.data;
	return askTab({
		request: {
			calls: "batch" in body.data ? body.data.batch : [body.data],
			isBatch,
		},
		signal: request.signal,
	});
}
