'use client';

import {
  BookOpen, Brain, Check, Cigarette, Circle, Coffee, Droplets, Dumbbell, Flame,
  Footprints, GraduationCap, Heart, Leaf, Moon, Music, PenLine, Pizza, Salad,
  Shield, Smartphone, Sparkles, Sun, Target, Timer, Utensils, Wallet, Wine, Zap,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * A closed registry of habit icons.
 *
 * Habits store an icon by *name*, so this map is the contract between the
 * database and the bundle. Importing icons individually keeps the whole
 * 6,000-icon lucide library out of the build, and an unknown name falls back to
 * a circle rather than crashing a row — which matters because the name is user
 * data that outlives any given version of this file.
 */
export const HABIT_ICONS: Record<string, LucideIcon> = {
  circle: Circle,
  check: Check,
  sparkles: Sparkles,
  moon: Moon,
  sun: Sun,
  smartphone: Smartphone,
  dumbbell: Dumbbell,
  droplets: Droplets,
  pizza: Pizza,
  salad: Salad,
  wine: Wine,
  heart: Heart,
  cigarette: Cigarette,
  utensils: Utensils,
  shield: Shield,
  timer: Timer,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  brain: Brain,
  flame: Flame,
  target: Target,
  leaf: Leaf,
  music: Music,
  coffee: Coffee,
  footprints: Footprints,
  'pen-line': PenLine,
  wallet: Wallet,
  zap: Zap,
};

/** Names offered in the habit editor's icon picker. */
export const ICON_NAMES = Object.keys(HABIT_ICONS);

export function HabitIcon({
  name,
  color = 'neutral',
  className,
  size = 18,
}: {
  name: string;
  color?: string;
  className?: string;
  size?: number;
}) {
  const Icon = HABIT_ICONS[name] ?? Circle;
  return (
    <Icon
      aria-hidden
      className={cn('shrink-0', className)}
      size={size}
      strokeWidth={2}
      style={{ color: `var(--hc-${color}, var(--hc-neutral))` }}
    />
  );
}
