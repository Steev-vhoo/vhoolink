import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/dal";
import { FRAME_TYPE, IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, VIDEO_TYPES, mediaPrefix } from "@/lib/media-limits";

/**
 * Issues short-lived client tokens so the browser can upload straight to Vercel Blob.
 * Only the signed-in user, only under their own folder, only allowed types and sizes.
 */
export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: "Uploads aren't set up: connect a Vercel Blob store (BLOB_READ_WRITE_TOKEN)." },
      { status: 503 },
    );
  }
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const user = await getCurrentUser();
        if (!user) throw new Error("Not signed in");
        const prefix = mediaPrefix(user.id);
        if (pathname.startsWith(`${prefix}frames/`)) {
          return { allowedContentTypes: [FRAME_TYPE], maximumSizeInBytes: 5 * 1024 * 1024, addRandomSuffix: true };
        }
        if (pathname.startsWith(`${prefix}originals/`)) {
          return {
            allowedContentTypes: [...IMAGE_TYPES, ...VIDEO_TYPES],
            maximumSizeInBytes: Math.max(MAX_IMAGE_BYTES, MAX_VIDEO_BYTES),
            addRandomSuffix: true,
          };
        }
        throw new Error("Invalid upload path");
      },
      // No onUploadCompleted: the browser registers the upload with a server action
      // once it finishes (that also works in local dev, where Blob can't call back).
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Upload failed" }, { status: 400 });
  }
}
