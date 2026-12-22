import type { StorageMigration } from "./base";
import type { ProjectRecord } from "./transformers/types";

/** Brings one project up to the newest format, without storing it. */
export async function upgradeProject({
	project,
	projectId,
	migrations,
}: {
	project: ProjectRecord;
	projectId: string;
	migrations: StorageMigration[];
}): Promise<ProjectRecord> {
	const newest = Math.max(...migrations.map(({ to }) => to));
	let upgraded = project;
	let version = getProjectVersion({ project });
	while (version < newest) {
		const migration = migrations.find(({ from }) => from === version);
		const result = await migration?.run({ projectId, project: upgraded });
		const next = result && getProjectVersion({ project: result.project });
		if (!result || result.skipped || !next || next <= version) {
			throw new Error("This project is too old to open");
		}
		upgraded = result.project;
		version = next;
	}
	return upgraded;
}

export function getProjectVersion({ project }: { project: ProjectRecord }): number {
	const versionValue = project.version;

	// v2 and up - has explicit version field
	if (typeof versionValue === "number") {
		return versionValue;
	}

	// v1 - has scenes array
	const scenesValue = project.scenes;
	if (Array.isArray(scenesValue) && scenesValue.length > 0) {
		return 1;
	}

	// v0 - no scenes
	return 0;
}
