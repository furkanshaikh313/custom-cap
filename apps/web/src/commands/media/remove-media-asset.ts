import { Command, type CommandResult } from "@/commands/base-command";
import { toast } from "sonner";
import { EditorCore } from "@/core";
import type { MediaAsset } from "@/media/types";
import { buildWaveformSourceKey } from "@/media/waveform-summary";
import { storageService } from "@/services/storage/service";
import { videoCache } from "@/services/video-cache/service";
import { waveformCache } from "@/services/waveform-cache/service";
import { withoutMedia } from "@/groups/media";
import type { SceneTracks } from "@/timeline";

export class RemoveMediaAssetCommand extends Command {
	private assetIndex = 0;
	private savedTracks: SceneTracks | null = null;
	private removedAsset: MediaAsset | null = null;

	constructor({
		projectId,
		assetId,
	}: {
		projectId: string;
		assetId: string;
	}) {
		super();
		this.projectId = projectId;
		this.assetId = assetId;
	}

	private projectId: string;
	private assetId: string;

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const assets = editor.media.getAssets();

		this.savedTracks = editor.scenes.getRootScene().tracks;

		this.assetIndex = assets.findIndex((media) => media.id === this.assetId);
		this.removedAsset = assets[this.assetIndex] ?? null;

		if (!this.removedAsset) {
			console.error("Media asset not found:", this.assetId);
			return;
		}

		// The asset's URLs stay valid, because undo puts the same asset back.
		videoCache.clearVideo({ mediaId: this.assetId });
		waveformCache.clearSource({
			sourceKey: buildWaveformSourceKey({
				kind: "media",
				id: this.assetId,
			}),
		});

		editor.media.setAssets({
			assets: assets.filter((media) => media.id !== this.assetId),
		});

		const tracks = withoutMedia({
			tracks: this.savedTracks,
			mediaId: this.assetId,
			time: editor.playback.getCurrentTime(),
		});
		if (tracks !== this.savedTracks) {
			editor.selection.clearSelection();
			editor.timeline.updateRootTracks(tracks);
		}

		storageService
			.removeMediaAsset({ projectId: this.projectId, id: this.assetId })
			.catch((error) => {
				console.error("Failed to delete media item:", error);
			});
	}

	undo(): void {
		const editor = EditorCore.getInstance();

		const mediaAsset = this.removedAsset;
		if (mediaAsset) {
			const assets = [...editor.media.getAssets()];
			assets.splice(this.assetIndex, 0, mediaAsset);
			editor.media.setAssets({ assets });

			storageService
				.restoreMediaAsset({ projectId: this.projectId, mediaAsset })
				.catch((error) => {
					console.error("Failed to restore media item on undo:", error);
					toast.error(`Couldn't bring back ${mediaAsset.name}`, {
						description:
							"The file is no longer in browser storage. Import it again to use it.",
					});
				});
		}

		if (this.savedTracks) {
			editor.timeline.updateRootTracks(this.savedTracks);
		}
	}
}
