const AUTO_SAVE_MEDIA_KEY = 'schoolstage_auto_save_media_v1';

export function readAutoSaveMediaPref(): boolean {
  try {
    return localStorage.getItem(AUTO_SAVE_MEDIA_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAutoSaveMediaPref(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SAVE_MEDIA_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage write failures
  }
}

function inferExtensionFromMimeOrKind(
  mimeType: string,
  kind: 'image' | 'video' | 'audio' | 'voice'
): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('mp4') && kind === 'video') return 'mp4';
  if (lower.includes('quicktime') || lower.includes('mov')) return 'mov';
  if (lower.includes('webm') && kind === 'video') return 'webm';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('flac')) return 'flac';
  if (kind === 'image') return 'jpg';
  if (kind === 'video') return 'mp4';
  if (kind === 'audio') return 'mp3';
  return 'm4a';
}

function sanitizeDownloadFileName(
  rawName: string | undefined,
  mimeType: string,
  kind: 'image' | 'video' | 'audio' | 'voice'
): string {
  const ext = inferExtensionFromMimeOrKind(mimeType, kind);
  const defaultBase =
    kind === 'image'
      ? `SchoolStage_Photo_${Date.now()}`
      : kind === 'video'
      ? `SchoolStage_Video_${Date.now()}`
      : kind === 'audio'
      ? `SchoolStage_Song_${Date.now()}`
      : `SchoolStage_VoiceNote_${Date.now()}`;

  const cleaned = (rawName || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .slice(0, 120);

  if (!cleaned) {
    return `${defaultBase}.${ext}`;
  }
  if (/\.[a-z0-9]{2,5}$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}.${ext}`;
}

export interface SaveMediaResult {
  ok: boolean;
  method?: 'share' | 'download';
  fileName?: string;
  error?: string;
}

/**
 * Fetches a shared photo, video, music song, or voice note as a Blob and saves it
 * to the phone's Gallery / Music / Downloads folder using Web Share (mobile) or
 * a Blob <a download> anchor with the real filename and proper extension.
 */
export async function saveMediaToPhone(params: {
  url: string;
  fileName?: string;
  kind: 'image' | 'video' | 'audio' | 'voice';
  mimeType?: string;
  preferNativeShare?: boolean;
}): Promise<SaveMediaResult> {
  const { url, fileName, kind, mimeType, preferNativeShare = true } = params;
  if (!url) {
    return { ok: false, error: 'Media link is unavailable.' };
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Download failed (${response.status})`);
    }
    const blob = await response.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Downloaded file was empty.');
    }

    const resolvedMime =
      mimeType ||
      blob.type ||
      (kind === 'image'
        ? 'image/jpeg'
        : kind === 'video'
        ? 'video/mp4'
        : 'audio/mpeg');
    const safeFileName = sanitizeDownloadFileName(fileName, resolvedMime, kind);

    // On mobile phones supporting File Web Share, offer native Save to Photos / Gallery / Files
    const isTouchMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

    if (
      preferNativeShare &&
      isTouchMobile &&
      typeof File !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      typeof navigator.share === 'function'
    ) {
      try {
        const file = new File([blob], safeFileName, { type: resolvedMime });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: safeFileName,
          });
          return { ok: true, method: 'share', fileName: safeFileName };
        }
      } catch (shareErr) {
        if ((shareErr as { name?: string })?.name === 'AbortError') {
          return { ok: false, error: 'Save cancelled.' };
        }
        // Fall through to standard Blob <a download>
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = safeFileName;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 10_000);

    return { ok: true, method: 'download', fileName: safeFileName };
  } catch (err) {
    // Fallback direct anchor download if CORS prevented fetch(url)
    try {
      const safeFileName = sanitizeDownloadFileName(fileName, mimeType || '', kind);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeFileName;
      anchor.rel = 'noopener noreferrer';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return { ok: true, method: 'download', fileName: safeFileName };
    } catch {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not save file to phone.',
      };
    }
  }
}
