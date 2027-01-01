import { useRef, useState } from 'react';

type Zone = { name: string; metal: number; organic: number; dense: number; level: 'clear' | 'review' | 'high' };
type Report = {
  source: string;
  metalShare: number;
  organicShare: number;
  denseShare: number;
  zones: Zone[];
  findings: string[];
  level: 'clear' | 'review' | 'high';
};

const COLS = 4;
const ROWS = 3;

function analyseCanvas(cv: HTMLCanvasElement, source: string): Report {
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const { width: w, height: h } = cv;
  const data = ctx.getImageData(0, 0, w, h).data;
  // Scanner backgrounds are dark, so exclude pixels close to the corner colour
  // instead of counting the whole background as dense material.
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
  const bg = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + (data[i + c] ?? 0), 0) / corners.length);
  const zones = Array.from({ length: COLS * ROWS }, (_, i) => ({
    name: `Zone ${String.fromCharCode(65 + Math.floor(i / COLS))}${(i % COLS) + 1}`,
    metal: 0, organic: 0, dense: 0, total: 0,
  }));
  let metal = 0, organic = 0, dense = 0, total = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4;
      const r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const bgDist = Math.hypot(r - (bg[0] ?? 0), g - (bg[1] ?? 0), b - (bg[2] ?? 0));
      if (bgDist < 22) continue;
      const isMetal = b > r + 30 && b > g + 8;
      const isOrganic = r > 110 && r > b + 55 && g > 40 && g < 185;
      const isDense = lum < 38;
      const zone = zones[Math.min(ROWS - 1, Math.floor((y / h) * ROWS)) * COLS + Math.min(COLS - 1, Math.floor((x / w) * COLS))]!;
      zone.total += 1; total += 1;
      if (isMetal) { zone.metal += 1; metal += 1; }
      if (isOrganic) { zone.organic += 1; organic += 1; }
      if (isDense) { zone.dense += 1; dense += 1; }
    }
  }
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  const zoneReports: Zone[] = zones.map((z) => {
    const m = pct(z.metal, z.total), o = pct(z.organic, z.total), d = pct(z.dense, z.total);
    const score = m + d;
    return { name: z.name, metal: m, organic: o, dense: d, level: score >= 22 ? 'high' : score >= 10 ? 'review' : 'clear' };
  });
  const flagged = zoneReports.filter((z) => z.level !== 'clear');
  const findings: string[] = [];
  if (flagged.length) findings.push(`Dense or high-Z material concentration in ${flagged.map((z) => z.name).join(', ')}. A human screener must inspect these zones first.`);
  if (pct(metal, total) >= 4) findings.push('Significant high-Z (blue) material present. In a real dual-energy scan this can be steel, lead, machinery, weapon parts or dense precious metal such as gold. Colour alone cannot tell them apart.');
  if (pct(organic, total) >= 6 && pct(metal, total) >= 2) findings.push('Organic mass sits alongside metal in the same scan. That combination is why screeners check for concealed devices, and it needs manual inspection plus explosive-trace testing, not a software verdict.');
  if (pct(dense, total) >= 8) findings.push('Large very dense or shielded areas detected. Shielding is itself a review trigger for smuggling checks, including gold and contraband concealment.');
  if (!findings.length) findings.push('No dense or high-Z concentration crossed the review threshold in this image. That is not a clearance. Image quality, scanner calibration and concealment can all hide material.');
  findings.push('This analyser reads a scanner image. It does not turn a phone or CCTV camera into an X-ray device, and it never confirms a bomb, weapon or smuggled gold by itself.');
  const level = zoneReports.some((z) => z.level === 'high') ? 'high' : flagged.length ? 'review' : 'clear';
  return { source, metalShare: pct(metal, total), organicShare: pct(organic, total), denseShare: pct(dense, total), zones: zoneReports, findings, level };
}

function drawOverlay(cv: HTMLCanvasElement, report: Report) {
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  const zw = cv.width / COLS, zh = cv.height / ROWS;
  report.zones.forEach((z, i) => {
    if (z.level === 'clear') return;
    const x = (i % COLS) * zw, y = Math.floor(i / COLS) * zh;
    ctx.strokeStyle = z.level === 'high' ? '#fb7185' : '#fbbf24';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 2, y + 2, zw - 4, zh - 4);
    ctx.fillStyle = z.level === 'high' ? '#fb7185' : '#fbbf24';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`${z.name} ${z.level.toUpperCase()}`, x + 8, y + 20);
  });
}

export function ScanLens() {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [err, setErr] = useState('');

  const run = (source: string) => {
    const cv = cvRef.current;
    if (!cv) return;
    try {
      const r = analyseCanvas(cv, source);
      drawOverlay(cv, r);
      setReport(r);
      setErr('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Scan analysis failed.');
    }
  };

  const loadFile = (file: File) => {
    const cv = cvRef.current;
    if (!cv) return;
    const img = new Image();
    img.onload = () => {
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#030812';
      ctx.fillRect(0, 0, cv.width, cv.height);
      const scale = Math.min(cv.width / img.width, cv.height / img.height);
      const w = img.width * scale, h = img.height * scale;
      ctx.drawImage(img, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
      URL.revokeObjectURL(img.src);
      run(file.name);
    };
    img.onerror = () => setErr('That file could not be read as an image. Use a PNG or JPEG export from the scanner.');
    img.src = URL.createObjectURL(file);
  };

  const demo = () => {
    const cv = cvRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    ctx.fillStyle = '#0a1628';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(50, 60, 540, 260);
    const blocks: [number, number, number, number, string, string][] = [
      [80, 110, 150, 130, 'rgba(249,115,22,0.85)', 'ORGANIC'],
      [270, 90, 120, 170, 'rgba(37,99,235,0.9)', 'HIGH-Z METAL'],
      [430, 140, 110, 90, 'rgba(2,6,23,0.98)', 'DENSE BLOCK'],
      [455, 105, 60, 30, 'rgba(249,115,22,0.85)', 'ORGANIC'],
    ];
    for (const [x, y, w, h, fill, label] of blocks) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#e2e8f0';
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(label, x + 8, y + 20);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px monospace';
    ctx.fillText('SYNTHETIC DEMO SCAN. NOT A REAL X-RAY IMAGE.', 50, 40);
    run('Synthetic demo scan');
  };

  return (
    <section className="card" aria-labelledby="scan-lens">
      <div className="row between">
        <h2 id="scan-lens">X-Ray Scan Lens: analyse a scanner image</h2>
        <span className="tag test">Human review required</span>
      </div>
      <p className="hint">
        Upload a dual-energy X-ray scan image from an authorised scanner. The lens segments
        high-Z metal (blue), organic material (orange) and very dense or shielded areas, then
        flags the zones a screener must inspect for weapons, device components or concealed
        dense material such as gold. Analysis runs in your browser. Nothing is uploaded.
      </p>
      <div className="row">
        <label className="btn small" style={{ cursor: 'pointer' }}>
          Upload scan image
          <input type="file" accept="image/*" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); }} />
        </label>
        <button type="button" className="btn small" onClick={demo}>Run synthetic demo scan</button>
      </div>
      <canvas ref={cvRef} width={640} height={380} style={{ width: '100%', borderRadius: 6, border: '1px solid var(--border)', background: '#030812' }} aria-label="X-ray scan analysis canvas with flagged zones" />
      {err && <p className="note bad" role="alert">{err}</p>}
      {report && (
        <div aria-live="polite">
          <p className={`note ${report.level === 'high' ? 'bad' : report.level === 'review' ? 'warn' : 'good'}`}>
            <strong>{report.level === 'high' ? 'HIGH: isolate and escalate for manual inspection.' : report.level === 'review' ? 'REVIEW: screener inspection needed.' : 'No zone crossed the review threshold.'}</strong>{' '}
            Source: {report.source}. High-Z metal {report.metalShare}%, organic {report.organicShare}%, very dense {report.denseShare}%.
          </p>
          <ul className="timeline">
            {report.findings.map((f) => <li key={f}>{f}</li>)}
          </ul>
          <div className="scroll" tabIndex={0}>
            <table>
              <thead><tr><th>Zone</th><th>High-Z metal</th><th>Organic</th><th>Very dense</th><th>Level</th></tr></thead>
              <tbody>
                {report.zones.map((z) => (
                  <tr key={z.name}><td>{z.name}</td><td>{z.metal}%</td><td>{z.organic}%</td><td>{z.dense}%</td><td>{z.level}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">
            If a real scan suggests a weapon or device: do not touch or move the item, clear the
            area, and call 112 for police and bomb-disposal support. For suspected smuggling,
            hold the consignment for customs or police inspection and explosive-trace testing.
          </p>
        </div>
      )}
    </section>
  );
}
