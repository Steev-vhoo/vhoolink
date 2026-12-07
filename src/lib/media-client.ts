"use client";

import { upload } from "@vercel/blob/client";
import {
  FRAME_MAX_EDGE,
  FRAME_TYPE,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  VIDEO_FRAMES,
  VIDEO_TYPES,
  mediaPrefix,
} from "@/lib/media-limits";

export type ProcessedMedia = {
  kind: "image" | "video";
  url: string;
  pathname: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  frameUrls: string[];
  warning?: string;
};

const MULTIPART_ABOVE = 20 * 1024 * 1024;

function safeName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 60) || "file";
  const ext = (name.match(/\.([a-zA-Z0-9]+)$/)?.[1] ?? "bin").toLowerCase();
  return { base, ext };
}

function toJpeg(source: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const scale = Math.min(1, FRAME_MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#fff"; // transparent PNGs become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), FRAME_TYPE, 0.85),
  );
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This image format can't be read in the browser."));
    img.src = url;
  });
}

function once(el: HTMLMediaElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error("This video can't be read in the browser.")); };
    const cleanup = () => { el.removeEventListener(event, ok); el.removeEventListener("error", fail); };
    el.addEventListener(event, ok);
    el.addEventListener("error", fail);
  });
}

async function videoFrames(url: string) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  await once(video, "loadeddata");
  const { duration, videoWidth: w, videoHeight: h } = video;
  const frames: Blob[] = [];
  for (let i = 0; i < VIDEO_FRAMES; i++) {
    video.currentTime = Math.min(duration - 0.05, ((i + 0.5) / VIDEO_FRAMES) * duration);
    await once(video, "seeked");
    frames.push(await toJpeg(video, w, h));
  }
  return { frames, duration, w, h };
}

async function put(pathname: string, body: Blob, contentType: string, onProgress?: (pct: number) => void) {
  return upload(pathname, body, {
    access: "public",
    handleUploadUrl: "/api/media/upload",
    contentType,
    multipart: body.size > MULTIPART_ABOVE,
    onUploadProgress: onProgress ? (e) => onProgress(e.percentage) : undefined,
  });
}

/**
 * Validate, make the model's copies (downscaled photo / video frames), and upload
 * everything straight from the browser to Vercel Blob.
 */
export async function processAndUpload(
  file: File,
  userId: string,
  onProgress: (pct: number) => void,
): Promise<ProcessedMedia> {
  const isImage = (IMAGE_TYPES as readonly string[]).includes(file.type);
  const isVideo = (VIDEO_TYPES as readonly string[]).includes(file.type);
  if (!isImage && !isVideo) {
    throw new Error(`${file.name}: use JPEG, PNG, WebP or GIF photos, or MP4, MOV or WebM videos.`);
  }
  if (isImage && file.size > MAX_IMAGE_BYTES) throw new Error(`${file.name} is larger than 20 MB.`);
  if (isVideo && file.size > MAX_VIDEO_BYTES) throw new Error(`${file.name} is larger than 200 MB.`);

  const { base, ext } = safeName(file.name);
  const prefix = mediaPrefix(userId);
  const local = URL.createObjectURL(file);
  try {
    let frames: Blob[] = [];
    let width: number | null = null;
    let height: number | null = null;
    let duration: number | null = null;
    let warning: string | undefined;

    if (isImage) {
      const img = await loadImage(local);
      width = img.naturalWidth;
      height = img.naturalHeight;
      frames = [await toJpeg(img, width, height)];
    } else {
      try {
        const v = await videoFrames(local);
        frames = v.frames;
        width = v.w;
        height = v.h;
        duration = Math.round(v.duration);
      } catch {
        warning = "Couldn't read frames from this video, so Claude will only know a video is attached.";
      }
    }

    // Frames are small; upload them first, then the original with progress.
    const frameUrls: string[] = [];
    for (const [i, f] of frames.entries()) {
      const r = await put(`${prefix}frames/${base}-${i + 1}.jpg`, f, FRAME_TYPE);
      frameUrls.push(r.url);
    }
    const original = await put(`${prefix}originals/${base}.${ext}`, file, file.type, onProgress);

    return {
      kind: isImage ? "image" : "video",
      url: original.url,
      pathname: original.pathname,
      contentType: file.type,
      sizeBytes: file.size,
      width,
      height,
      durationSeconds: duration,
      frameUrls,
      warning,
    };
  } finally {
    URL.revokeObjectURL(local);
  }
}
