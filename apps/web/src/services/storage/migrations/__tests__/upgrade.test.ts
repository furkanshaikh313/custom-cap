import { describe, expect, test } from "bun:test";
import { V29toV30Migration } from "../v29-to-v30";
import { V30toV31Migration } from "../v30-to-v31";
import { upgradeProject } from "../upgrade";

const migrations = [new V30toV31Migration(), new V29toV30Migration()];
const createProject = (version: number) => ({
	id: "p",
	version,
	metadata: { id: "p", name: "Old" },
	scenes: [
		{
			id: "s",
			tracks: {
				overlay: [],
				audio: [],
				main: {
					id: "t",
					elements: [{ id: "e", type: "video", masks: [{ type: "custom" }] }],
				},
			},
		},
	],
});

describe("upgradeProject", () => {
	test("runs every step up to the newest version", async () => {
		const project = createProject(29);
		const upgraded = await upgradeProject({
			project,
			projectId: "p",
			migrations,
		});
		expect(upgraded.version).toBe(31);
		expect(JSON.stringify(upgraded)).toContain('"freeform"');
		expect(project.version).toBe(29);
	});

	test("leaves a current project alone, and refuses one it can't upgrade", async () => {
		const current = createProject(31);
		expect(
			await upgradeProject({ project: current, projectId: "p", migrations }),
		).toBe(current);
		expect(
			upgradeProject({ project: createProject(12), projectId: "p", migrations }),
		).rejects.toThrow("too old");
	});
});
