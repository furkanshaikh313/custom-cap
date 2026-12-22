import {
	IndexedDBAdapter,
	deleteDatabase,
} from "@/services/storage/indexeddb-adapter";
import type { StorageMigration } from "./base";
import type { ProjectRecord } from "./transformers/types";
import { getProjectId, isRecord } from "./transformers/utils";
import { getProjectVersion, upgradeProject } from "./upgrade";

export interface StorageMigrationResult {
	migratedCount: number;
}

export interface MigrationProgress {
	isMigrating: boolean;
	fromVersion: number | null;
	toVersion: number | null;
	projectName: string | null;
}

let hasCleanedUpMetaDb = false;

const MIN_MIGRATION_DISPLAY_MS = 1000;

interface RunOptions {
	migrations: StorageMigration[];
	onProgress?: (progress: MigrationProgress) => void;
}

let lastRun: Promise<unknown> = Promise.resolve();

/**
 * Upgrades every stored project. Runs wait for each other, as two at once
 * would upgrade the same project twice.
 */
export function runStorageMigrations(
	options: RunOptions,
): Promise<StorageMigrationResult> {
	const run = lastRun.then(() => upgradeStoredProjects(options));
	lastRun = run.catch(() => {});
	return run;
}

async function upgradeStoredProjects({
	migrations,
	onProgress,
}: RunOptions): Promise<StorageMigrationResult> {
	// One-time cleanup: delete the old global version database
	if (!hasCleanedUpMetaDb) {
		try {
			await deleteDatabase({ dbName: "video-editor-meta" });
		} catch {
			// Ignore errors - DB might not exist
		}
		hasCleanedUpMetaDb = true;
	}

	const projectsAdapter = new IndexedDBAdapter<ProjectRecord>({
		dbName: "video-editor-projects",
		storeName: "projects",
	});

	const projects = await projectsAdapter.getAll();

	const targetVersion = Math.max(...migrations.map(({ to }) => to));
	let migratedCount = 0;
	let migrationStartTime: number | null = null;

	for (const project of projects) {
		if (typeof project !== "object" || project === null) {
			continue;
		}

		const projectId = getProjectId({ project });
		if (!projectId) {
			continue;
		}

		const currentVersion = getProjectVersion({ project });
		if (currentVersion >= targetVersion) {
			continue;
		}

		// Track when we first showed the migration dialog
		if (migrationStartTime === null) {
			migrationStartTime = Date.now();
		}

		const projectName = getProjectName({ project });
		onProgress?.({
			isMigrating: true,
			fromVersion: currentVersion,
			toVersion: targetVersion,
			projectName,
		});

		try {
			const upgraded = await upgradeProject({ project, projectId, migrations });
			// Stored in one go, so a failure leaves the project as it was.
			await projectsAdapter.set({ key: projectId, value: upgraded });
			migratedCount++;
			for (const migration of migrations) {
				if (migration.from < currentVersion) continue;
				migration
					.cleanUp({ projectId, project: upgraded })
					.catch((error) =>
						console.warn(`Clean-up failed for project ${projectId}:`, error),
					);
			}
		} catch (error) {
			// The other projects can still be upgraded.
			console.error(`Failed to upgrade project ${projectId}:`, error);
		}
	}

	// Ensure dialog is visible for minimum time so users can see it
	if (migrationStartTime !== null) {
		const elapsed = Date.now() - migrationStartTime;
		if (elapsed < MIN_MIGRATION_DISPLAY_MS) {
			await new Promise((resolve) =>
				setTimeout(resolve, MIN_MIGRATION_DISPLAY_MS - elapsed),
			);
		}
	}

	onProgress?.({
		isMigrating: false,
		fromVersion: null,
		toVersion: null,
		projectName: null,
	});

	return { migratedCount };
}

function getProjectName({
	project,
}: {
	project: ProjectRecord;
}): string | null {
	const metadata = project.metadata;
	if (isRecord(metadata) && typeof metadata.name === "string") {
		return metadata.name;
	}

	// v0 had name directly on project
	if (typeof project.name === "string") {
		return project.name;
	}

	return null;
}
