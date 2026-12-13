/**
 * Browser Speech Synthesis Voice Alert Manager.
 * Guarantees each hazard alert triggers at most once per active navigation session
 * and unlocks mobile Safari / Android Chrome audio via direct user-gesture speech.
 */

class VoiceAlertService {
  private spokenHazardKeys = new Set<string>();
  private enabled = true;
  private lang = 'en-IN';

  public setLanguage(lang: string): void {
    this.lang = lang || 'en-IN';
  }

  public getLanguage(): string {
    return this.lang;
  }

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    if (!val && this.isSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public resetSession(): void {
    this.spokenHazardKeys.clear();
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  /** Must be called directly inside a user tap/click handler on mobile browsers. */
  public unlockAndConfirm(message = 'Live voice hazard alerts active.'): void {
    this.enabled = true;
    if (!this.isSupported()) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(message);
      utterance.rate = 1.02;
      utterance.volume = 0.95;
      utterance.lang = 'en-IN';
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore on unsupported environments
    }
  }

  public speakHazard(hazardId: number, prompt: string): boolean {
    const key = `hazard:${hazardId}`;
    if (!this.enabled || this.spokenHazardKeys.has(key)) {
      return false;
    }
    this.spokenHazardKeys.add(key);
    this.speakRaw(prompt);
    return true;
  }

  public speakRaw(text: string): void {
    if (!this.enabled || !this.isSupported()) return;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      utterance.volume = 0.95;
      utterance.lang = this.lang;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis may fail silently in headless browsers
    }
  }
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const voiceAlerts = new VoiceAlertService();
