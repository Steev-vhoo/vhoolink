/** Shared by browser and server so both enforce the same rules. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const FRAME_TYPE = "image/jpeg";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB
/** LinkedIn allows up to 20 images per post; Claude sees a downscaled copy of each. */
export const MAX_IMAGES = 9;
/** LinkedIn posts carry one video, and it can't be mixed with images. */
export const MAX_VIDEOS = 1;
export const VIDEO_FRAMES = 4;
/** Long edge of the copies sent to Claude (larger images are downscaled by the API anyway). */
export const FRAME_MAX_EDGE = 1568;

export function mediaPrefix(userId: string) {
  return `media/${userId}/`;
}

/** Either up to MAX_IMAGES images, or a single video. */
export function checkMediaMix(kinds: ("image" | "video")[]): string | null {
  const videos = kinds.filter((k) => k === "video").length;
  const images = kinds.length - videos;
  if (videos > MAX_VIDEOS) return "A LinkedIn post can have one video.";
  if (videos && images) return "LinkedIn doesn't allow photos and a video in the same post.";
  if (images > MAX_IMAGES) return `Attach up to ${MAX_IMAGES} photos.`;
  return null;
}
