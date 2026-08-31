import { describe, expect, it } from 'vitest';
import { STAGES, buildTree, computeGrowth, growthMessage } from '@/lib/domain/growth';
import { dataset, focus } from '../factories';

const TODAY = '2026-08-31';

describe('growth stages', () => {
  it('starts as a seed with nothing logged', () => {
    const g = computeGrowth(dataset(), TODAY);
    expect(g.stage.key).toBe('seed');
    expect(g.totalMinutes).toBe(0);
  });

  it('a single session is enough to sprout', () => {
    // The most important threshold: a new user must see the thing respond.
    const g = computeGrowth(dataset({ focusSessions: [focus(TODAY, 25)] }), TODAY);
    expect(g.stage.key).toBe('sprout');
  });

  it('accumulates across every session ever logged', () => {
    const g = computeGrowth(
      dataset({ focusSessions: [focus('2026-01-01', 60), focus('2026-05-05', 90), focus(TODAY, 30)] }),
      TODAY,
    );
    expect(g.totalMinutes).toBe(180);
    expect(g.stage.key).toBe('seedling');
  });

  it('counts only the last seven days in the week figure', () => {
    const g = computeGrowth(
      dataset({ focusSessions: [focus('2026-08-01', 100), focus('2026-08-30', 45), focus(TODAY, 15)] }),
      TODAY,
    );
    expect(g.weekMinutes).toBe(60);
    expect(g.totalMinutes).toBe(160);
  });

  it('counts distinct days, not sessions', () => {
    const g = computeGrowth(
      dataset({ focusSessions: [focus(TODAY, 25), focus(TODAY, 25), focus('2026-08-30', 25)] }),
      TODAY,
    );
    expect(g.activeDays).toBe(2);
  });

  it('never regresses — there is no decay', () => {
    // A long gap must not shrink the tree. Punishing a quiet week would turn
    // the reward into an obligation.
    const old = dataset({ focusSessions: [focus('2026-01-01', 700)] });
    const g = computeGrowth(old, TODAY);
    expect(g.stage.key).toBe('sapling');
    expect(g.weekMinutes).toBe(0);
  });

  it('reports progress toward the next stage', () => {
    // Halfway between seedling (120) and sapling (600) is 360.
    const g = computeGrowth(dataset({ focusSessions: [focus(TODAY, 360)] }), TODAY);
    expect(g.stage.key).toBe('seedling');
    expect(g.next?.key).toBe('sapling');
    expect(g.progressToNext).toBeCloseTo(0.5);
    expect(g.minutesToNext).toBe(240);
  });

  it('tops out cleanly at the final stage', () => {
    const g = computeGrowth(dataset({ focusSessions: [focus(TODAY, 100000)] }), TODAY);
    expect(g.next).toBeNull();
    expect(g.progressToNext).toBe(1);
    expect(growthMessage(g)).toContain('Fully grown');
  });

  it('ignores zero-length sessions', () => {
    const g = computeGrowth(dataset({ focusSessions: [focus(TODAY, 0)] }), TODAY);
    expect(g.totalMinutes).toBe(0);
    expect(g.activeDays).toBe(0);
  });

  it('thresholds are strictly increasing', () => {
    for (let i = 1; i < STAGES.length; i++) {
      expect((STAGES[i] as { at: number }).at).toBeGreaterThan((STAGES[i - 1] as { at: number }).at);
    }
  });
});

describe('tree geometry', () => {
  it('the seed draws nothing', () => {
    const shape = buildTree(STAGES[0]!);
    expect(shape.branches).toHaveLength(0);
    expect(shape.leaves).toHaveLength(0);
  });

  it('is deterministic — the same stage always draws the same tree', () => {
    // A tree that reshuffled on every render would feel like a screensaver
    // rather than something the user grew.
    const a = buildTree(STAGES[4]!, 0.5);
    const b = buildTree(STAGES[4]!, 0.5);
    expect(a).toEqual(b);
  });

  it('later stages are larger', () => {
    const small = buildTree(STAGES[2]!, 1);
    const large = buildTree(STAGES[5]!, 1);
    expect(large.branches.length).toBeGreaterThan(small.branches.length);
  });

  it('respects the stage leaf budget', () => {
    for (const stage of STAGES) {
      expect(buildTree(stage, 1).leaves.length).toBeLessThanOrEqual(stage.leaves);
    }
  });

  it('grows visibly as progress accrues within a stage', () => {
    const early = buildTree(STAGES[4]!, 0);
    const late = buildTree(STAGES[4]!, 1);
    const reach = (s: typeof early) => Math.min(...s.branches.map((b) => b.y2));
    // Higher on screen means a smaller y.
    expect(reach(late)).toBeLessThan(reach(early));
  });

  it('stays inside the viewbox', () => {
    for (const stage of STAGES) {
      for (const b of buildTree(stage, 1).branches) {
        expect(b.x2).toBeGreaterThan(-20);
        expect(b.x2).toBeLessThan(120);
        expect(b.y2).toBeGreaterThan(-20);
        expect(b.y2).toBeLessThanOrEqual(100);
      }
    }
  });

  it('is rooted at the ground', () => {
    const shape = buildTree(STAGES[3]!, 1);
    const trunk = shape.branches[0]!;
    expect(trunk.x1).toBe(50);
    expect(trunk.y1).toBe(96);
  });
});
