/**
 * SnapFlyer Gate Mode
 * 
 * Haptics, audio, same-browser key guard for event verification.
 */

import type { GatePass, RSVPVerification } from '../types.js';

// ============================================================================
// Audio Context (Web Audio API)
// ============================================================================

let audioContext: AudioContext | null = null;

/**
 * Initialize audio context
 */
function initAudioContext(): AudioContext {
  if (!audioContext) {
    const AudioContextClass = (window.AudioContext || (window as any).webkitAudioContext);
    audioContext = new AudioContextClass();
  }
  return audioContext;
}

/**
 * Play chime (ascending tones)
 */
function playChime(): void {
  const ctx = initAudioContext();
  const now = ctx.currentTime;
  
  // Ascending sequence: C4, E4, G4
  const frequencies = [261.63, 329.63, 392.00];
  
  frequencies.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = 'sine';
    osc.frequency.value = freq;
    
    gain.gain.setValueAtTime(0.1, now + i * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.2 + 0.3);
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    osc.start(now + i * 0.2);
    osc.stop(now + i * 0.2 + 0.3);
  });
}

/**
 * Play buzz (denied pass)
 */
function playBuzz(): void {
  const ctx = initAudioContext();
  const now = ctx.currentTime;
  
  // Low buzz sequence
  const frequencies = [100, 80, 100];
  const durations = [0.15, 0.08, 0.15];
  
  frequencies.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    
    gain.gain.setValueAtTime(0.1, now + i * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.25 + durations[i]);
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    osc.start(now + i * 0.25);
    osc.stop(now + i * 0.25 + durations[i]);
  });
}

// ============================================================================
// Haptics (navigator.vibrate)
// ============================================================================

/**
 * Play valid pass vibration
 */
function vibrateValid(): void {
  if (navigator.vibrate) {
    navigator.vibrate([60]);
  }
}

/**
 * Play denied pass vibration
 */
function vibrateDenied(): void {
  if (navigator.vibrate) {
    navigator.vibrate([120, 60, 120]);
  }
}

// ============================================================================
// Gate Mode Functions
// ============================================================================

/**
 * Verify gate pass
 */
export function verifyGatePass(pass: GatePass, storedPasses: string[]): RSVPVerification {
  // Check for duplicates
  const isDuplicate = storedPasses.includes(pass.checkInTag);
  
  // Verify pass data
  const isValid = pass.status !== 'denied';
  
  return {
    valid: isValid,
    duplicate: isDuplicate,
    guestName: pass.guestName,
    guestCount: 1,
    timestamp: Date.now(),
    checkInTag: pass.checkInTag
  };
}

/**
 * Handle valid gate pass
 */
export function handleValidPass(onMuted: boolean): void {
  if (!onMuted) {
    playChime();
  }
  vibrateValid();
}

/**
 * Handle denied gate pass
 */
export function handleDeniedPass(onMuted: boolean, isDuplicate: boolean): void {
  if (!onMuted) {
    playBuzz();
  }
  vibrateDenied();
}

// ============================================================================
// Same-Browser Key Guard
// ============================================================================

/**
 * Check if running in in-app WebView
 */
export function isInAppWebView(): boolean {
  const ua = navigator.userAgent.toLowerCase();
  
  // Detect common in-app browsers
  const inAppBrowsers = [
    'facebook',     // Facebook in-app browser
    'instagram',    // Instagram in-app browser
    'twitter',      // Twitter in-app browser
    'whatsapp',     // WhatsApp
    'linkedin',     // LinkedIn in-app
    'embed',        // Generic embedded
    'wrapper'       // Generic wrapper
  ];
  
  return inAppBrowsers.some(browser => ua.includes(browser));
}

/**
 * Detect in-app WebView and prompt user
 */
export function detectAndPromptWebView(): boolean {
  if (isInAppWebView()) {
    // Show prompt
    alert('Please load this page in a main browser (Chrome/Safari) for gate mode to work correctly. localStorage will not match in embedded browsers.');
    return true;
  }
  return false;
}

/**
 * Store pass in session storage for gate mode
 */
export function storePassInSession(pass: GatePass): void {
  const sessionPasses = JSON.parse(sessionStorage.getItem('snapflyer_passes') || '[]');
  sessionPasses.push({
    ...pass,
    timestamp: Date.now()
  });
  sessionStorage.setItem('snapflyer_passes', JSON.stringify(sessionPasses));
}

/**
 * Get stored passes from session
 */
export function getStoredPasses(): GatePass[] {
  return JSON.parse(sessionStorage.getItem('snapflyer_passes') || '[]');
}

// ============================================================================
// Gate Mode State
// ============================================================================

export interface GateModeState {
  active: boolean;
  muted: boolean;
  validCount: number;
  deniedCount: number;
  lastScan: number;
}

/**
 * Initialize gate mode state
 */
export function initializeGateModeState(): GateModeState {
  return {
    active: false,
    muted: false,
    validCount: 0,
    deniedCount: 0,
    lastScan: 0
  };
}

/**
 * Toggle gate mode
 */
export function toggleGateMode(state: GateModeState, active: boolean): GateModeState {
  return { ...state, active };
}

/**
 * Toggle mute
 */
export function toggleMute(state: GateModeState, muted: boolean): GateModeState {
  return { ...state, muted };
}

/**
 * Record valid pass
 */
export function recordValidPass(state: GateModeState): GateModeState {
  return {
    ...state,
    validCount: state.validCount + 1,
    lastScan: Date.now()
  };
}

/**
 * Record denied pass
 */
export function recordDeniedPass(state: GateModeState): GateModeState {
  return {
    ...state,
    deniedCount: state.deniedCount + 1,
    lastScan: Date.now()
  };
}

// ============================================================================
// Demo Gate Passes
// ============================================================================

export const DEMO_GATE_PASSES: GatePass[] = [
  {
    eventId: 'demo-concert-1',
    guestId: 'guest-001',
    guestName: 'John Doe',
    timestamp: Date.now(),
    status: 'pending',
    checkInTag: 'tag-001'
  },
  {
    eventId: 'demo-concert-1',
    guestId: 'guest-002',
    guestName: 'Jane Smith',
    timestamp: Date.now(),
    status: 'pending',
    checkInTag: 'tag-002'
  },
  {
    eventId: 'demo-concert-1',
    guestId: 'guest-003',
    guestName: 'Bob Johnson',
    timestamp: Date.now(),
    status: 'pending',
    checkInTag: 'tag-003'
  }
] as const;
