import { fail, getPageOrigin } from "@/editor-api/server/access";
import { takeUpload } from "@/editor-api/server/hub";

export const dynamic = "force-dynamic";

/** The file that came with a request, for the editor's page. */
export async function GET(request: Request) {
	const id = new URL(request.url).searchParams.get("id") ?? "";
	const data = getPageOrigin(request) ? takeUpload({ id }) : null;
	if (!data) return fail({ status: 404, message: "Not found" });
	return new Response(data, {
		headers: { "Content-Type": "application/octet-stream" },
	});
}
