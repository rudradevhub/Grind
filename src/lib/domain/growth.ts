/**
 * The grove — the app's reward system.
 *
 * Deep work is the one thing here with no natural feedback: a habit tick is its
 * own small reward, but forty-five minutes of concentration produces a number
 * that means nothing on its own. So focus time grows a tree.
 *
 * Three rules keep this from becoming the cartoon-coin gamification the brief
 * rules out:
 *
 *   1. It only ever accumulates. There is no wilting, no decay, no streak to
 *      lose. Punishing a quiet week is what turns a reward into an obligation.
 *   2. It is honest. Growth is a direct function of minutes actually focused,
 *      and the thresholds are stated in the UI. Nothing is fudged to keep you
 *      chasing the next stage.
 *   3. It is quiet. A tree drawn in one ink colour, in the same line weight as
 *      the rest of the app — not a badge, not confetti.
 */

import type { Dataset, ISODate } from '@/lib/types';
import { addDays, dateRange } from './dates';

export interface GrowthStage {
  key: string;
  name: string;
  /** Cumulative focus minutes required to reach this stage. */
  at: number;
  /** How the tree is drawn: recursion depth and canopy density. */
  depth: number;
  leaves: number;
  /** Shown when the stage is first reached. */
  note: string;
}

/**
 * Thresholds are deliberately generous early and long later. The first stage is
 * a single focus session, because the moment that matters most is the one where
 * a new user learns the thing responds to them at all.
 */
export const STAGES: GrowthStage[] = [
  { key: 'seed', name: 'Seed', at: 0, depth: 0, leaves: 0, note: 'Nothing planted yet. One session starts it.' },
  { key: 'sprout', name: 'Sprout', at: 25, depth: 2, leaves: 0, note: 'It broke the surface.' },
  { key: 'seedling', name: 'Seedling', at: 120, depth: 3, leaves: 3, note: 'Two hours of real attention.' },
  { key: 'sapling', name: 'Sapling', at: 600, depth: 4, leaves: 8, note: 'Ten hours. This is a habit now.' },
  { key: 'young', name: 'Young tree', at: 1800, depth: 5, leaves: 18, note: 'Thirty hours of deep work.' },
  { key: 'mature', name: 'Mature tree', at: 4500, depth: 6, leaves: 34, note: 'Seventy-five hours. Genuinely rare.' },
  { key: 'ancient', name: 'Ancient', at: 9000, depth: 7, leaves: 52, note: 'A hundred and fifty hours. Few people get here.' },
];

export interface GrowthState {
  /** Cumulative focus minutes, all time. */
  totalMinutes: number;
  stage: GrowthStage;
  stageIndex: number;
  next: GrowthStage | null;
  /** 0..1 toward the next stage. 1 when fully grown. */
  progressToNext: number;
  minutesToNext: number;
  /** Minutes focused in the last seven days, for the near-term readout. */
  weekMinutes: number;
  /** Days with at least one session, all time. */
  activeDays: number;
}

export function computeGrowth(data: Dataset, today: ISODate): GrowthState {
  let totalSeconds = 0;
  const days = new Set<ISODate>();
  const weekWindow = new Set(dateRange(addDays(today, -6), today));
  let weekSeconds = 0;

  for (const session of data.focusSessions) {
    if (session.duration_seconds <= 0) continue;
    totalSeconds += session.duration_seconds;
    days.add(session.date);
    if (weekWindow.has(session.date)) weekSeconds += session.duration_seconds;
  }

  const totalMinutes = Math.floor(totalSeconds / 60);

  let stageIndex = 0;
  for (let i = 0; i < STAGES.length; i++) {
    if (totalMinutes >= (STAGES[i] as GrowthStage).at) stageIndex = i;
  }

  const stage = STAGES[stageIndex] as GrowthStage;
  const next = STAGES[stageIndex + 1] ?? null;
  const span = next ? next.at - stage.at : 0;
  const done = totalMinutes - stage.at;

  return {
    totalMinutes,
    stage,
    stageIndex,
    next,
    progressToNext: next ? Math.max(0, Math.min(1, done / span)) : 1,
    minutesToNext: next ? Math.max(0, next.at - totalMinutes) : 0,
    weekMinutes: Math.floor(weekSeconds / 60),
    activeDays: days.size,
  };
}

// ---------------------------------------------------------------------------
// Tree geometry
// ---------------------------------------------------------------------------

export interface Branch {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** 0 = trunk, increasing outward. Drives stroke width. */
  depth: number;
}

export interface Leaf {
  x: number;
  y: number;
  r: number;
}

export interface TreeShape {
  branches: Branch[];
  leaves: Leaf[];
}

/**
 * A tiny deterministic PRNG (mulberry32).
 *
 * The tree must look organic but never change between renders — a shape that
 * reshuffles on every re-render would feel like a screensaver rather than
 * something you grew.
 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds the tree for a stage, in a 0..100 by 0..100 coordinate space with the
 * trunk rooted at the bottom centre.
 *
 * `partial` (0..1) grows the newest branches in as progress accrues toward the
 * next stage, so the tree visibly responds to a single session rather than
 * standing still until a threshold flips.
 */
export function buildTree(stage: GrowthStage, partial = 0, seed = 7): TreeShape {
  const branches: Branch[] = [];
  const leaves: Leaf[] = [];

  if (stage.depth === 0) {
    // The seed: just a mound and a dot, so the empty state is still a drawing.
    return { branches, leaves };
  }

  const random = rng(seed);
  const trunkLength = 26;

  function grow(x: number, y: number, angle: number, length: number, depth: number): void {
    if (depth > stage.depth) return;

    // The outermost ring of branches eases in with progress toward the next stage.
    const isNewest = depth === stage.depth;
    const scale = isNewest ? 0.35 + 0.65 * partial : 1;
    const effective = length * scale;
    if (effective < 1) return;

    const x2 = x + Math.cos(angle) * effective;
    const y2 = y - Math.sin(angle) * effective;
    branches.push({ x1: x, y1: y, x2, y2, depth });

    if (depth === stage.depth) {
      leaves.push({ x: x2, y: y2, r: 1.3 + random() * 0.85 });
      return;
    }

    // Two children, occasionally three, with a jittered spread so the canopy
    // does not read as a fractal diagram.
    const spread = 0.42 + random() * 0.22;
    const shrink = 0.72 + random() * 0.06;
    grow(x2, y2, angle + spread, effective * shrink, depth + 1);
    grow(x2, y2, angle - spread, effective * shrink, depth + 1);
    if (depth >= 2 && random() > 0.68) {
      grow(x2, y2, angle + (random() - 0.5) * 0.3, effective * shrink * 0.8, depth + 1);
    }
  }

  grow(50, 96, Math.PI / 2, trunkLength, 1);

  // Trim the canopy to the stage's leaf budget, keeping the highest ones so the
  // silhouette stays top-weighted like a real crown.
  leaves.sort((a, b) => a.y - b.y);
  return { branches, leaves: leaves.slice(0, stage.leaves) };
}

/** A short, non-pushy line for the current state. */
export function growthMessage(growth: GrowthState): string {
  if (growth.totalMinutes === 0) return 'Your grove starts with one session.';
  if (!growth.next) return 'Fully grown. The sessions still count.';
  const hours = Math.floor(growth.minutesToNext / 60);
  const mins = growth.minutesToNext % 60;
  const remaining = hours > 0 ? `${hours}h ${mins > 0 ? `${mins}m` : ''}`.trim() : `${mins}m`;
  return `${remaining} of focus until ${growth.next.name.toLowerCase()}.`;
}
