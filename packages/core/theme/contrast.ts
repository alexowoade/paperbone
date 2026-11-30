/**
 * WCAG AA Contrast Normalization Module
 * 
 * Ensures text colors meet WCAG AA contrast requirements (4.5:1 for normal text).
 */

/**
 * Calculate contrast ratio between two colors
 */
export function calculateContrastRatio(color1: string, color2: string): number {
  const l1 = luminance(color1);
  const l2 = luminance(color2);
  
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Check if colors meet WCAG AA requirements
 */
export function meetsWcagAa(color1: string, color2: string, size: 'normal' | 'large' = 'normal'): boolean {
  const ratio = calculateContrastRatio(color1, color2);
  
  if (size === 'large') {
    // Large text: 3:1 at 18pt/14pt bold
    return ratio >= 3.0;
  }
  
  // Normal text: 4.5:1
  return ratio >= 4.5;
}

/**
 * Normalize colors for WCAG AA compliance
 */
export function normalizeForContrast(
  backgroundColor: string,
  textColor: string
): { background: string; foreground: string } {
  const ratio = calculateContrastRatio(backgroundColor, textColor);
  
  if (ratio >= 4.5) {
    return { background: backgroundColor, foreground: textColor };
  }
  
  // Adjust foreground color
  const adjustedForeground = adjustForContrast(textColor, backgroundColor, 4.5, 'lighter');
  
  return { background: backgroundColor, foreground: adjustedForeground };
}

/**
 * Adjust color to meet contrast requirement
 */
function adjustForContrast(
  color: string,
  contrastWith: string,
  targetRatio: number,
  direction: 'lighter' | 'darker' | 'both'
): string {
  const rgb = hexToRgb(color);
  const targetRgb = hexToRgb(contrastWith);
  
  let bestColor = color;
  let bestRatio = calculateContrastRatio(color, contrastWith);
  
  // Try adjusting lightness
  for (let lightness = 0; lightness <= 100; lightness += 5) {
    const adjusted = adjustLightness(color, lightness);
    const ratio = calculateContrastRatio(adjusted, contrastWith);
    
    if (ratio >= targetRatio && ratio > bestRatio) {
      bestColor = adjusted;
      bestRatio = ratio;
    }
  }
  
  return bestColor;
}

/**
 * Adjust lightness of a color
 */
function adjustLightness(color: string, lightness: number): string {
  const rgb = hexToRgb(color);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  
  hsl.l = Math.max(0, Math.min(100, lightness));
  
  const newRgb = hslToRgb(hsl.h, hsl.s, hsl.l);
  return rgbToHex(newRgb);
}

/**
 * Calculate luminance
 */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  
  // Apply sRGB gamma correction
  const adjust = (c: number) => {
    const sRGB = c / 255;
    return sRGB <= 0.03928
      ? sRGB / 12.92
      : Math.pow((sRGB + 0.055) / 1.055, 2.4);
  };
  
  const r = adjust(rgb.r);
  const g = adjust(rgb.g);
  const b = adjust(rgb.b);
  
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Convert RGB to hex
 */
function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  const toHex = (n: number) => {
    const hex = Math.max(0, Math.min(255, Math.round(n))).toString(16);
    return hex.length === 1 ? `0${hex}` : hex;
  };
  
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

/**
 * Convert hex to RGB
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const r = parseInt(hex.substring(1, 3), 16);
  const g = parseInt(hex.substring(3, 5), 16);
  const b = parseInt(hex.substring(5, 7), 16);
  return { r, g, b };
}

/**
 * Convert RGB to HSL
 */
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  };
}

/**
 * Convert HSL to RGB
 */
function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h /= 360;
  s /= 100;
  l /= 100;
  
  let r, g, b;
  
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  
  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255)
  };
}

/**
 * Find accessible text color for a background
 */
export function findAccessibleTextColor(backgroundColor: string): string {
  // Try white first
  if (meetsWcagAa(backgroundColor, '#FFFFFF')) {
    return '#FFFFFF';
  }
  
  // Try black
  if (meetsWcagAa(backgroundColor, '#000000')) {
    return '#000000';
  }
  
  // Find best match
  const rgb = hexToRgb(backgroundColor);
  const bgLuminance = luminance(backgroundColor);
  
  // Binary search for best contrast
  let bestColor = '#000000';
  let bestRatio = 0;
  
  for (let brightness = 0; brightness <= 255; brightness += 5) {
    const color = rgbToHex({ r: brightness, g: brightness, b: brightness });
    const ratio = calculateContrastRatio(color, backgroundColor);
    
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestColor = color;
    }
  }
  
  return bestColor;
}
