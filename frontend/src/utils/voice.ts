/**
 * Browser Speech Synthesis Voice Alert Manager.
 * Guarantees each hazard alert triggers at most once per active navigation session.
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

export const voiceAlerts = new VoiceAlertService();
