import { fail, refuseProgram } from "@/editor-api/server/access";
import { askTab } from "@/editor-api/server/hub";

export const dynamic = "force-dynamic";

/** Runs a command that takes a file, which is the request's body. */
export async function POST(request: Request) {
	const refusal = refuseProgram(request);
	if (refusal) return refusal;
	const query = new URL(request.url).searchParams;
	const command = query.get("command") ?? "media.import";
	const name = query.get("name");
	if (!name || !request.body) {
		return fail({
			status: 400,
			message: "Send the file as the body, and its name as ?name=…",
		});
	}
	let params: unknown;
	try {
		params = JSON.parse(query.get("params") ?? "{}");
	} catch {
		return fail({ status: 400, message: "?params= isn't valid JSON" });
	}
	return askTab({
		request: { calls: [{ command, params }], isBatch: false },
		file: { name, data: request.body },
		signal: request.signal,
	});
}
