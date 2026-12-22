import type { CameraLookup } from "@/scene3d/camera";
import { BaseNode } from "./base-node";

export type RootNodeParams = {
	duration: number;
	cameraLookup?: CameraLookup;
};

export class RootNode extends BaseNode<RootNodeParams> {
	get duration() {
		return this.params.duration ?? 0;
	}
}
