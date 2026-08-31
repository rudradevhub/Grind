/**
 * Applies the stored theme before the first paint.
 *
 * This has to be a blocking inline script in <head>. Anything that runs after
 * hydration — a layout effect, a provider — paints the default theme first and
 * then corrects it, which is the white flash every dark-mode app is judged on.
 *
 * The script resolves "system" to a concrete light/dark value so the rest of the
 * CSS only ever has to reason about `data-theme`, never about a media query.
 */

const SCRIPT = `(function(){
  try {
    var stored = localStorage.getItem('grind.theme') || 'system';
    var motion = localStorage.getItem('grind.motion') || 'auto';
    var dark = stored === 'dark' ||
      (stored === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var el = document.documentElement;
    el.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (motion === 'reduce') el.setAttribute('data-motion', 'reduce');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}

export const THEME_KEY = 'grind.theme';
export const MOTION_KEY = 'grind.motion';

export type ThemeChoice = 'light' | 'dark' | 'system';

/** Writes the choice and applies it immediately, keeping both in step. */
export function applyTheme(choice: ThemeChoice): void {
  if (typeof document === 'undefined') return;
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* private mode: the theme still applies for this session */
  }
  const dark =
    choice === 'dark' ||
    (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}

export function readTheme(): ThemeChoice {
  if (typeof localStorage === 'undefined') return 'system';
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function applyMotion(reduce: boolean): void {
  if (typeof document === 'undefined') return;
  try {
    localStorage.setItem(MOTION_KEY, reduce ? 'reduce' : 'auto');
  } catch {
    /* ignore */
  }
  if (reduce) document.documentElement.setAttribute('data-motion', 'reduce');
  else document.documentElement.removeAttribute('data-motion');
}
