import { EVENT_TYPES, type EngineEvent, type EventType } from './contract.ts';
import type { OrtLike, OrtSession } from './detector.ts';

/** AudioSet classes, by YAMNet index, grouped into the events we report. Checked against yamnet_class_map.csv in the tests. */
export const AUDIO_GROUPS: { type: EventType; threshold: number; classes: Record<number, string> }[] = [
  { type: 'distress_audio', threshold: 0.35, classes: { 11: 'Screaming', 9: 'Yell', 22: 'Wail, moan' } },
  { type: 'explosion_audio', threshold: 0.35, classes: { 420: 'Explosion', 421: 'Gunshot, gunfire', 422: 'Machine gun', 423: 'Fusillade' } },
  { type: 'glass_break_audio', threshold: 0.35, classes: { 435: 'Glass', 437: 'Shatter' } },
];
export const AUDIO_RATE = 16000;
const HOP_S = 0.48;

export class AudioEvents {
  private constructor(private ort: OrtLike, private session: OrtSession) {}
  static async load(ort: OrtLike, model: Uint8Array, options?: object) { return new AudioEvents(ort, await ort.InferenceSession.create(model, options)); }
  /** Mono 16 kHz samples in, sound events out. It recognises kinds of sound; it does not transcribe speech. */
  async analyse(samples: Float32Array): Promise<EngineEvent[]> {
    const out: EngineEvent[] = [], chunk = AUDIO_RATE * 30;
    for (let at = 0; at < samples.length; at += chunk) {
      const part = samples.subarray(at, at + chunk); if (part.length < AUDIO_RATE) break;
      const r = await this.session.run({ [this.session.inputNames[0]!]: new this.ort.Tensor('float32', part.slice(), [part.length]) } as never);
      const s = r[this.session.outputNames[0]!]!, n = s.dims[0]!, c = s.dims[1]!, x = s.data as Float32Array;
      for (const g of AUDIO_GROUPS) for (let f = 0; f < n; f++) {
        let best = 0, name = '';
        for (const [i, label] of Object.entries(g.classes)) if (x[f * c + +i]! > best) { best = x[f * c + +i]!; name = label; }
        if (best < g.threshold) continue;
        const t = at / AUDIO_RATE + f * HOP_S, last = out.findLast((e) => e.type === g.type);
        if (last && t - last.endS < 3) { last.endS = +(t + 0.96).toFixed(2); if (best > last.confidence) { last.confidence = +best.toFixed(3); last.evidenceTimeS = +t.toFixed(2); } continue; }
        out.push({ type: g.type, label: EVENT_TYPES[g.type].label, severity: EVENT_TYPES[g.type].severity, confidence: +best.toFixed(3), startS: +t.toFixed(2), endS: +(t + 0.96).toFixed(2), bbox: null, trackIds: [], explanation: `The sound resembles "${name}".`, evidenceTimeS: +t.toFixed(2) });
      }
    }
    return out;
  }
}
