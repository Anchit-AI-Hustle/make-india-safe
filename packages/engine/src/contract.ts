/**
 * engine/v1: the stable contract between the vision engine and the products that use it.
 * Additive changes only. A breaking change means a new contract name, engine/v2.
 *
 * Every event is an observation for a person to check. It is never a finding that an
 * offence happened, and it never identifies anyone.
 */
export const CONTRACT = 'engine/v1' as const;
export const ENGINE_VERSION = '1.0.0';

export type Point = [number, number];
/** x1, y1, x2, y2 as fractions of the frame, 0 to 1. */
export type Box = [number, number, number, number];
export type Severity = 'low' | 'medium' | 'high' | 'critical';

export const EVENT_TYPES = {
  collision_suspected: { label: 'Possible collision', group: 'road', severity: 'critical' },
  near_miss: { label: 'Possible near miss', group: 'road', severity: 'medium' },
  wrong_way: { label: 'Vehicle against permitted direction', group: 'road', severity: 'high' },
  overspeed: { label: 'Vehicle above set speed', group: 'road', severity: 'medium' },
  red_light_crossing: { label: 'Vehicle crossed on red', group: 'road', severity: 'medium' },
  triple_riding: { label: 'Three or more on a two-wheeler', group: 'road', severity: 'medium' },
  stalled_vehicle: { label: 'Stationary vehicle on carriageway', group: 'road', severity: 'medium' },
  congestion: { label: 'Traffic congestion', group: 'road', severity: 'low' },
  pedestrian_on_road: { label: 'Person on carriageway', group: 'road', severity: 'high' },
  animal_on_road: { label: 'Animal on carriageway', group: 'road', severity: 'medium' },
  access_blocked: { label: 'Emergency access blocked', group: 'road', severity: 'high' },
  physical_altercation: { label: 'Possible physical altercation', group: 'public', severity: 'high' },
  zone_intrusion: { label: 'Person in restricted area', group: 'public', severity: 'medium' },
  unattended_object: { label: 'Unattended bag', group: 'public', severity: 'medium' },
  crowd_density: { label: 'Crowd above set size', group: 'public', severity: 'medium' },
  crowd_surge: { label: 'Sudden crowd movement', group: 'public', severity: 'high' },
  fall_suspected: { label: 'Possible fall', group: 'public', severity: 'high' },
  fire: { label: 'Possible fire', group: 'public', severity: 'critical' },
  smoke: { label: 'Possible smoke', group: 'public', severity: 'high' },
  distress_audio: { label: 'Possible distress sound', group: 'audio', severity: 'high' },
  explosion_audio: { label: 'Explosion or gunshot-like sound', group: 'audio', severity: 'critical' },
  glass_break_audio: { label: 'Breaking glass sound', group: 'audio', severity: 'medium' },
} as const satisfies Record<string, { label: string; group: 'road' | 'public' | 'audio'; severity: Severity }>;
export type EventType = keyof typeof EVENT_TYPES;

export type ZoneKind = 'road' | 'restricted' | 'emergency_access' | 'crowd';
export interface Zone {
  id: string;
  name: string;
  kind: ZoneKind;
  polygon: Point[];
  /** Permitted travel direction in the image, for wrong-way checks. */
  direction?: Point;
  speedLimitKmh?: number;
}
export interface SceneConfig {
  zones: Zone[];
  /** Four image points and their real positions in metres. Speed and near-miss checks need it. */
  ground?: { image: [Point, Point, Point, Point]; metres: [Point, Point, Point, Point] };
  /** A signal head and the line it controls. Travel across the line in `direction` counts. */
  signal?: { lamp: Box; stopLine: [Point, Point]; direction: Point };
}
/** Four points give a ground plane only when no three of them lie on one line, in the picture or on the ground. */
export function groundIsUsable(g: { image: Point[]; metres: Point[] }): boolean {
  const flat = (p: Point[]) => { const size = Math.max(...p.flatMap((a) => p.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])))); return [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]].some(([a, b, c]) => { const [x, y, z] = [p[a!]!, p[b!]!, p[c!]!]; return !(Math.abs((y[0] - x[0]) * (z[1] - x[1]) - (z[0] - x[0]) * (y[1] - x[1])) > size * size * 1e-3); }); };
  return !flat(g.image) && !flat(g.metres);
}
export interface RuleSettings {
  stalledSeconds: number;
  unattendedSeconds: number;
  crowdSize: number;
  congestionVehicles: number;
  /** Speed must exceed the limit by this share before it is reported. */
  speedTolerance: number;
  disabled: EventType[];
}
export const DEFAULT_RULES: RuleSettings = {
  stalledSeconds: 20, unattendedSeconds: 20, crowdSize: 25, congestionVehicles: 8, speedTolerance: 0.1,
  // Crash detection raised an alert on 15 of 20 ordinary traffic clips (eval/results/crash_clips.json), so it stays off unless a person asks for it.
  disabled: ['collision_suspected'],
};

export interface AnalyseOptions {
  /** Frames analysed per second of footage. */
  sampleFps?: number;
  /** Scene classifiers run on every Nth analysed frame. 0 turns them off. */
  headEvery?: number;
  scene?: SceneConfig;
  rules?: Partial<RuleSettings>;
  /** Off unless the operator confirms the audio was lawfully recorded. */
  audio?: boolean;
  minScore?: number;
  maxDurationS?: number;
  signal?: AbortSignal;
}
export interface EngineEvent {
  type: EventType;
  label: string;
  severity: Severity;
  /** Model or rule score, 0 to 1. It is not the probability that the event is real. */
  confidence: number;
  startS: number;
  endS: number;
  bbox: Box | null;
  trackIds: number[];
  explanation: string;
  /** Time of the clearest frame, for the evidence still. */
  evidenceTimeS: number;
}
export interface EngineResult {
  contract: typeof CONTRACT;
  engineVersion: string;
  models: { id: string; version: string; licence: string }[];
  source: { name: string; durationS: number; /** How much was really analysed. Less than durationS when the footage is longer than the limit. */ analysedS: number; width: number; height: number; sha256: string | null };
  settings: { sampleFps: number; headEvery: number; audio: boolean };
  performance: { framesAnalysed: number; wallMs: number; detectMsMedian: number; realTimeFactor: number; runtime: string };
  counts: { vehicles: number; people: number };
  events: EngineEvent[];
}
export interface Detection { cls: string; score: number; box: Box }
export interface FrameObservation { t: number; detections: Detection[]; heads?: Record<string, number>; headBoxes?: Record<string, Box>; signalRed?: boolean | null }
export interface Pixels { width: number; height: number; /** RGBA */ data: Uint8ClampedArray | Uint8Array }

export const VEHICLES = new Set(['car', 'motorcycle', 'bus', 'truck', 'bicycle']);
export const ANIMALS = new Set(['cow', 'dog', 'horse', 'sheep', 'elephant']);
export const BAGS = new Set(['backpack', 'handbag', 'suitcase']);
