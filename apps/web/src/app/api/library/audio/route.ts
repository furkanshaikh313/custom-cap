import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/auth/rate-limit";
import { webEnv } from "@/env/web";

/**
 * Music and sound effects from Openverse (openverse.org), limited to licenses
 * that allow commercial use and editing: CC0, CC BY and the public domain mark.
 * Sound effects come from Freesound through Openverse.
 */
const OPENVERSE = "https://api.openverse.org/v1/audio/";

const querySchema = z.object({
	q: z.string().trim().min(1).max(200),
	kind: z.enum(["music", "sfx"]).default("music"),
	page: z.coerce.number().int().min(1).max(50).default(1),
});

const resultSchema = z.object({
	id: z.string(),
	title: z.string().nullable().optional(),
	creator: z.string().nullable().optional(),
	license: z.string(),
	license_version: z.string().nullable().optional(),
	license_url: z.string().nullable().optional(),
	foreign_landing_url: z.string().nullable().optional(),
	url: z.string(),
	duration: z.number().nullable().optional(),
	source: z.string(),
	attribution: z.string().nullable().optional(),
	tags: z.array(z.object({ name: z.string() })).nullable().optional(),
});

const responseSchema = z.object({
	result_count: z.number(),
	page_count: z.number(),
	results: z.array(z.unknown()),
});

let token: { value: string; expiresAt: number } | null = null;

/** Bearer token for a registered Openverse app, if one is configured. */
async function getOpenverseToken(): Promise<string | null> {
	const id = webEnv.OPENVERSE_CLIENT_ID;
	const secret = webEnv.OPENVERSE_CLIENT_SECRET;
	if (!id || !secret) return null;
	if (token && token.expiresAt > Date.now() + 60_000) return token.value;
	const response = await fetch("https://api.openverse.org/v1/auth_tokens/token/", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
	});
	if (!response.ok) return null;
	const body = (await response.json()) as { access_token: string; expires_in: number };
	token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
	return token.value;
}

const ALLOWED_HOSTS = ["cdn.freesound.org", "prod-1.storage.jamendo.com", "upload.wikimedia.org"];

function isPlayableUrl(url: string): boolean {
	try {
		const { protocol, hostname } = new URL(url);
		return protocol === "https:" && ALLOWED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
	} catch {
		return false;
	}
}

export async function GET(request: NextRequest) {
	try {
		const { limited } = await checkRateLimit({ request });
		if (limited) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	} catch {
		// Rate limiting needs Redis; without it (local dev) requests go through.
	}

	const { searchParams } = new URL(request.url);
	const parsed = querySchema.safeParse({
		q: searchParams.get("q") ?? "",
		kind: searchParams.get("kind") ?? undefined,
		page: searchParams.get("page") ?? undefined,
	});
	if (!parsed.success) {
		return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
	}
	const { q, kind, page } = parsed.data;

	const upstream = new URL(OPENVERSE);
	upstream.searchParams.set("q", q);
	upstream.searchParams.set("license", "cc0,by,pdm");
	upstream.searchParams.set("page", String(page));
	upstream.searchParams.set("page_size", "20");
	upstream.searchParams.set("mature", "false");
	if (kind === "music") {
		upstream.searchParams.set("category", "music");
	} else {
		upstream.searchParams.set("source", "freesound");
		upstream.searchParams.set("length", "shortest");
	}

	try {
		const bearer = await getOpenverseToken().catch(() => null);
		const response = await fetch(upstream, {
			headers: {
				Accept: "application/json",
				"User-Agent": "custom-cap-editor",
				...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
			},
			// The free limit is small, and the library hardly changes in a day.
			next: { revalidate: 24 * 3600 },
		});
		if (response.status === 429) {
			// There is a limit for each minute and one for each day.
			const waitSeconds = Number(response.headers.get("retry-after"));
			const isShort = waitSeconds > 0 && waitSeconds <= 120;
			return NextResponse.json(
				{
					error: bearer || isShort
						? "The music library is busy. Try again in a minute."
						: "The music library has reached its free daily limit. Add an Openverse API key (OPENVERSE_CLIENT_ID / OPENVERSE_CLIENT_SECRET) to raise it.",
				},
				{ status: 429 },
			);
		}
		if (!response.ok) {
			return NextResponse.json({ error: "Library is unavailable" }, { status: 502 });
		}
		const body = responseSchema.parse(await response.json());
		const items = body.results.flatMap((raw) => {
			const result = resultSchema.safeParse(raw);
			if (!result.success || !isPlayableUrl(result.data.url)) return [];
			const r = result.data;
			const version = r.license_version ? ` ${r.license_version}` : "";
			const licenseName =
				r.license === "cc0" ? "CC0 1.0" : r.license === "pdm" ? "Public Domain Mark" : `CC ${r.license.toUpperCase()}${version}`;
			return [
				{
					id: `openverse:${r.id}`,
					title: r.title?.trim() || "Untitled",
					creator: r.creator?.trim() || "Unknown",
					durationSeconds: r.duration ? r.duration / 1000 : null,
					url: r.url,
					license: licenseName,
					licenseUrl: r.license_url ?? null,
					landingUrl: r.foreign_landing_url ?? null,
					source: r.source,
					attribution:
						r.attribution ??
						`"${r.title ?? "Untitled"}" by ${r.creator ?? "Unknown"}, ${licenseName}`,
					tags: (r.tags ?? []).map((tag) => tag.name).slice(0, 8),
				},
			];
		});
		return NextResponse.json({
			items,
			page,
			hasMore: page < body.page_count,
		});
	} catch (error) {
		console.error("Library audio search failed:", error);
		return NextResponse.json({ error: "Library is unavailable" }, { status: 502 });
	}
}
