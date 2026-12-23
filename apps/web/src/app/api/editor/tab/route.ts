import {
	fail,
	getPageOrigin,
	writeAccessFile,
} from "@/editor-api/server/access";
import { answerRequest, connectTab } from "@/editor-api/server/hub";

export const dynamic = "force-dynamic";

const notFound = () => fail({ status: 404, message: "Not found" });

/** Tells the editor's page whether there is an API to connect to. */
export async function HEAD(request: Request) {
	return new Response(null, { status: getPageOrigin(request) ? 204 : 404 });
}

/** The connection the editor's page gets its requests through. */
export async function GET(request: Request) {
	const url = getPageOrigin(request);
	if (!url) return notFound();
	await writeAccessFile({ url });
	return connectTab({ signal: request.signal });
}

/** The page's answer to one request. */
export async function POST(request: Request) {
	const id = new URL(request.url).searchParams.get("id") ?? "";
	if (!getPageOrigin(request)) return notFound();
	return (await answerRequest({ id, request }))
		? new Response(null, { status: 204 })
		: notFound();
}
