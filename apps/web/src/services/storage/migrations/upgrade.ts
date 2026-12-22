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
	while (typeof upgraded.version === "number" && upgraded.version < newest) {
		const { version } = upgraded;
		const migration = migrations.find(({ from }) => from === version);
		const result = await migration?.run({ projectId, project: upgraded });
		if (!result || result.skipped || result.project.version === version) {
			throw new Error("This project is too old to open");
		}
		upgraded = result.project;
	}
	return upgraded;
}
