/**
 * SnapFlyer Theme Extractor
 * 
 * Extract colors from flyer image and pack into #s= URL fragment.
 */

import type { ThemeData } from '../types.js';
import { extractDominantColors } from '@core/theme/extract.js';
import { calculateContrastRatio, normalizeForContrast } from '@core/theme/contrast.js';

// ============================================================================
// Theme Extraction from Image
// ============================================================================

/**
 * Extract theme from flyer image
 */
export async function extractThemeFromImage(imageSource: string | HTMLImageElement | HTMLCanvasElement): Promise<ThemeData> {
  const colorsData = await extractDominantColors(imageSource, 3);
  
  const { background, foreground } = normalizeForContrast(colorsData.background, colorsData.foreground);
  
  return {
    colors: colorsData.colors,
    background,
    foreground
  };
}

/**
 * Extract theme from file input
 */
export async function extractThemeFromFile(file: File): Promise<ThemeData> {
  const reader = new FileReader();
  const promise = new Promise<ThemeData>((resolve, reject) => {
    reader.onload = async (e) => {
      try {
        const imageUrl = e.target?.result as string;
        const theme = await extractThemeFromImage(imageUrl);
        resolve(theme);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
  });
  reader.readAsDataURL(file);
  return promise;
}

// ============================================================================
// Pack Theme into URL Fragment
// ============================================================================

/**
 * Pack theme colors into #s= URL fragment
 * Format: #s=<base64-encoded-theme-data>
 */
export function packThemeIntoURL(theme: ThemeData): string {
  const data = {
    colors: theme.colors,
    background: theme.background,
    foreground: theme.foreground,
    timestamp: Date.now()
  };
  
  const json = JSON.stringify(data);
  const encoded = btoa(json);
  
  return `#s=${encoded}`;
}

/**
 * Extract theme from URL fragment
 */
export function extractThemeFromURL(urlFragment: string): ThemeData | null {
  try {
    if (!urlFragment.startsWith('#s=')) return null;
    
    const encoded = urlFragment.substring(3);
    const json = atob(encoded);
    const data = JSON.parse(json);
    
    return {
      colors: data.colors,
      background: data.background,
      foreground: data.foreground
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Apply Theme to Styles
// ============================================================================

/**
 * Generate CSS from theme
 */
export function generateThemeCSS(theme: ThemeData): string {
  return `
    :root {
      --theme-primary: ${theme.colors[0]};
      --theme-secondary: ${theme.colors[1]};
      --theme-background: ${theme.background};
      --theme-foreground: ${theme.foreground};
    }
  `;
}

/**
 * Apply theme to document
 */
export function applyThemeToDocument(theme: ThemeData): void {
  const root = document.documentElement;
  const { primary, secondary } = pickAccents(theme);
  root.style.setProperty('--theme-primary', primary);
  root.style.setProperty('--theme-secondary', secondary);
  root.style.setProperty('--theme-background', theme.background);
  root.style.setProperty('--theme-foreground', theme.foreground);
  
  // Apply inline styles to elements
  document.body.style.backgroundColor = theme.background;
  document.body.style.color = theme.foreground;
}

/**
 * Smallest contrast against the background for a palette colour to serve as
 * an accent (button fills, active tab). Below this the fill is hard to tell
 * apart from the page. Label legibility is handled separately: text on an
 * accent picks its own ink.
 */
export const ACCENT_MIN_CONTRAST = 1.5;

/**
 * Choose the accent colours for the event page.
 *
 * The extractor orders the palette by dominance and uses the most dominant
 * colour as the background, so the accents are the next most dominant
 * colours that stand out from it. When the poster has nothing distinct
 * enough, the foreground stands in, then the primary repeats.
 */
export function pickAccents(theme: ThemeData): { primary: string; secondary: string } {
  const background = theme.background.toLowerCase();
  
  const distinct = theme.colors.filter(color =>
    color.toLowerCase() !== background &&
    calculateContrastRatio(color, theme.background) >= ACCENT_MIN_CONTRAST
  );
  
  const primary = distinct[0] ?? theme.foreground;
  const secondary = distinct.find(color => color.toLowerCase() !== primary.toLowerCase()) ?? primary;
  
  return { primary, secondary };
}

// ============================================================================
// Demo Themes
// ============================================================================

export const DEMO_THEMES: ThemeData[] = [
  {
    colors: ['#0f3460', '#16213e', '#1a1a2e'],
    background: '#0f3460',
    foreground: '#ffffff'
  },
  {
    colors: ['#e94560', '#0f3460', '#16213e'],
    background: '#e94560',
    foreground: '#ffffff'
  },
  {
    colors: ['#10b981', '#0f3460', '#16213e'],
    background: '#10b981',
    foreground: '#ffffff'
  },
  {
    colors: ['#f59e0b', '#0f3460', '#16213e'],
    background: '#f59e0b',
    foreground: '#ffffff'
  }
] as const;
