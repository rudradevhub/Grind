'use client';

import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { buildTree, type GrowthState } from '@/lib/domain/growth';

/**
 * The grove, drawn as inline SVG.
 *
 * One ink colour, the same stroke weights as the rest of the app, and no
 * animation beyond the branches easing in as they appear. It should read as a
 * drawing the user earned, not as a game asset.
 */
export function Tree({
  growth,
  size = 220,
  className,
  animate = true,
}: {
  growth: GrowthState;
  size?: number;
  className?: string;
  animate?: boolean;
}) {
  const { branches, leaves } = useMemo(
    () => buildTree(growth.stage, growth.progressToNext),
    [growth.stage, growth.progressToNext],
  );

  const empty = branches.length === 0;

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={cn('shrink-0 overflow-visible', className)}
      role="img"
      aria-label={`${growth.stage.name}. ${Math.floor(growth.totalMinutes / 60)} hours of focus so far.`}
    >
      {/* Ground line — present at every stage so the seed still has a place. */}
      <line
        x1="26"
        y1="96.5"
        x2="74"
        y2="96.5"
        stroke="var(--border-strong)"
        strokeWidth="1"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />

      {empty ? (
        <circle cx="50" cy="93" r="2.4" fill="var(--ink-3)" />
      ) : (
        <>
          {branches.map((b, i) => (
            <line
              key={i}
              x1={b.x1}
              y1={b.y1}
              x2={b.x2}
              y2={b.y2}
              stroke="var(--ink)"
              // Thicker at the trunk, tapering outward.
              strokeWidth={Math.max(0.7, 2.9 - b.depth * 0.42)}
              strokeLinecap="round"
              opacity={0.9}
              style={
                animate
                  ? { animation: `grind-fade-in var(--dur-slow) var(--ease) ${Math.min(i * 12, 600)}ms both` }
                  : undefined
              }
            />
          ))}
          {leaves.map((l, i) => (
            <circle
              key={i}
              cx={l.x}
              cy={l.y}
              r={l.r}
              fill="var(--success)"
              opacity={0.78}
              style={
                animate
                  ? { animation: `grind-pop var(--dur-slow) var(--ease) ${600 + Math.min(i * 22, 700)}ms both` }
                  : undefined
              }
            />
          ))}
        </>
      )}
    </svg>
  );
}

/**
 * The compact form for the dashboard — the same drawing, small, with no
 * animation so it does not redraw itself every time the day's data changes.
 */
export function TreeMark({ growth, size = 44 }: { growth: GrowthState; size?: number }) {
  return <Tree growth={growth} size={size} animate={false} />;
}
