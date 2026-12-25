// Runs the whole engine on labelled clips and scores one kind of event for each clip.
// Usage: npx tsx eval/clips.ts FOLDER NORMAL_SUBFOLDER EVENT_TYPE OUT.json   (FOLDER holds one subfolder for each class)
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { analyse } from '@mis/engine';
import { loadModels, openVideo } from '@mis/engine/node';

const [folder, normal, type, out] = process.argv.slice(2) as [string, string, string, string], models = await loadModels(), rows = [];
for (const kind of (await readdir(folder, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()) for (const file of (await readdir(join(folder, kind))).filter((f) => /\.(mov|mp4|webm|avi)$/i.test(f)).sort()) {
  const r = await analyse(await openVideo(join(folder, kind, file)), models, { rules: { disabled: [] } }), found = r.events.filter((e) => e.type === type);
  rows.push({ positive: kind !== normal, kind, seconds: r.source.durationS, wallMs: r.performance.wallMs, found: found.map((e) => ({ t: e.startS, confidence: e.confidence, why: e.explanation })), other: r.events.filter((e) => e.type !== type).map((e) => e.type) }); console.error(kind, r.source.durationS, found.length);
}
const tp = rows.filter((r) => r.positive && r.found.length).length, fn = rows.filter((r) => r.positive && !r.found.length).length, fp = rows.filter((r) => !r.positive && r.found.length).length, tn = rows.filter((r) => !r.positive && !r.found.length).length;
const normalHours = rows.filter((r) => !r.positive).reduce((s, r) => s + r.seconds, 0) / 3600, falseAlarms = rows.filter((r) => !r.positive).reduce((s, r) => s + r.found.length, 0);
const report = { type, clips: rows.length, tp, fp, fn, tn, recall: tp / (tp + fn), precision: tp + fp ? tp / (tp + fp) : null, clipFalseAlarmRate: fp / (fp + tn), falseAlarms, normalMinutes: +(normalHours * 60).toFixed(1), realTimeFactor: +(rows.reduce((s, r) => s + r.seconds, 0) / (rows.reduce((s, r) => s + r.wallMs, 0) / 1000)).toFixed(2), rows };
await writeFile(out, JSON.stringify(report, null, 1)); console.log(JSON.stringify({ ...report, rows: undefined }));
