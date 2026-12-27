import type { MediaSnapshot } from "./types";

/**
 * Tight, lag-free playback clock driven by `performance.now()` dead-reckoning
 * anchored to Windows SMTC updates. Supports an explicit user `offsetMs`
 * so lyrics align precisely on Spotify, YouTube Music, Apple Music, or Bluetooth audio.
 */
export class SyncEngine {
  private anchorPosMs = 0;
  private anchorPerfMs = performance.now();
  private isPlaying = false;
  private durationMs = 0;

  updateFromSnapshot(snap: MediaSnapshot): void {
    const nowPerf = performance.now();
    const nowEpoch = Date.now();
    const lagMs = snap.isPlaying
      ? Math.max(0, Math.min(2000, nowEpoch - snap.updatedAtEpochMs))
      : 0;
    const incomingPos = snap.positionMs + lagMs;

    const predicted = this.getRawPositionMs(nowPerf);
    const drift = incomingPos - predicted;
    const absDrift = Math.abs(drift);

    // Snap immediately on pause/resume, track duration change, seek, or noticeable drift
    if (
      snap.isPlaying !== this.isPlaying ||
      snap.durationMs !== this.durationMs ||
      absDrift > 180
    ) {
      this.anchorPosMs = incomingPos;
      this.anchorPerfMs = nowPerf;
    } else if (absDrift > 40) {
      // Gentle phase-locked trim without introducing visible jump or lag
      this.anchorPosMs = predicted + drift * 0.18;
      this.anchorPerfMs = nowPerf;
    }

    this.isPlaying = snap.isPlaying;
    this.durationMs = snap.durationMs;
  }

  private getRawPositionMs(nowPerf: number): number {
    if (!this.isPlaying) {
      return this.anchorPosMs;
    }
    const elapsed = Math.max(0, nowPerf - this.anchorPerfMs);
    const candidate = this.anchorPosMs + elapsed;
    return this.durationMs > 0 ? Math.min(candidate, this.durationMs) : candidate;
  }

  getPositionMs(offsetMs = 0): number {
    const raw = this.getRawPositionMs(performance.now()) + offsetMs;
    return Math.max(0, this.durationMs > 0 ? Math.min(raw, this.durationMs) : raw);
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }
}
