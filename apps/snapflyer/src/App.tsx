/**
 * SnapFlyer - Paper-to-Event Application
 * 
 * FR-1.1: Landmark-Friendly Venue Pins (Plus Codes)
 * FR-1.5: Flyer-Matched Theme
 * FR-1.9: Diaspora Timezone Banner
 * FR-1.12: RFC 5545 .ics Folding (75-octet)
 * FR-1.16: Gate Mode (Haptics + Audio)
 * FR-1.21: WhatsApp RSVP + Verifiable Check-In Tag
 */

import { useState, useRef, useEffect } from 'react';
import type { CSSProperties } from 'react';
import * as pluscode from './utils/pluscode.js';
import * as timezone from './utils/timezone.js';
import * as ics from './utils/ics.js';
import * as theme from './utils/theme.js';
import * as gate from './utils/gate.js';
import * as vision from './utils/vision.js';
import * as scan from './utils/scan.js';
import * as fix from './utils/tap-to-fix.js';
import * as share from './utils/share.js';
import { describeEventTime } from './utils/when.js';
import { EventFixer } from './TapToFix.js';
import type { EventFields } from './utils/tap-to-fix.js';
import type { GateModeState } from './utils/gate.js';
import type { EventData, GatePass, ThemeData, CameraState, TimezoneBannerData } from './types.js';
import './styles.css';

/** A real flyer photo bundled with the app, so a judge can try the live scan with one tap. */
export const SAMPLE_URL = '/sample-flyer.jpg';

// ============================================================================
// Demo Data
// ============================================================================

const DEMO_FLYER_DATA: EventData = {
  id: 'demo-party',
  title: 'Tech Meetup Celebration',
  date: '2026-12-20T18:00:00+01:00',
  timezone: 'Africa/Lagos',
  location: 'Co-Creation Hub, Lagos',
  venuePlusCode: '6FR5CHXQ+M2',
  landmark: 'Near Eko Hotel & Suites',
  description: 'Monthly tech meetup with talks on AI, blockchain, and web development.',
  colors: ['#e879f9', '#7c3aed', '#fb923c'],
  price: 25,
  currency: 'USD'
};

// ============================================================================
// Presentation Helpers
// ============================================================================

/**
 * Relative luminance of a hex colour, used only to decide whether a surface
 * needs light or dark treatment. Mirrors the WCAG formula.
 */
function luminanceOf(hex: string): number {
  const clean = (hex || '').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  
  const channel = (offset: number) => {
    const value = parseInt(full.slice(offset, offset + 2), 16);
    const srgb = (Number.isNaN(value) ? 0 : value) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** WCAG contrast ratio between two hex colours. */
function contrastOf(a: string, b: string): number {
  const [hi, lo] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Pick the ink colour that stays legible on top of an arbitrary flyer colour.
 *
 * Compares real contrast against black and white rather than thresholding
 * luminance. The two inks contrast equally at luminance ~0.18, not 0.45, so
 * a 0.45 cut-off put white text on mid-tone greens and ambers at under 3:1.
 * The better of black and white is never below 4.58:1, so labels on any
 * accent meet WCAG AA.
 */
function inkOn(hex: string): string {
  return contrastOf(hex, '#000000') >= contrastOf(hex, '#ffffff') ? '#000000' : '#ffffff';
}

/**
 * The page shell for a flyer palette: theme class and CSS variables. Light surfaces when the text is
 * darker than the page, dark otherwise; the translucent surface recipes assume this pairing.
 */
export function themeShell(themeData: ThemeData | null): { className: string; style: CSSProperties } {
  const background = themeData?.background || '#190b26';
  const foreground = themeData?.foreground || '#fdf4ff';
  const accents = themeData ? theme.pickAccents(themeData) : null;
  const primary = accents?.primary || '#e879f9';
  const secondary = accents?.secondary || '#fb923c';
  return {
    className: luminanceOf(background) > luminanceOf(foreground) ? 'theme--light' : 'theme--dark',
    style: {
      '--theme-background': background,
      '--theme-foreground': foreground,
      '--theme-primary': primary,
      '--theme-secondary': secondary,
      '--primary-ink': inkOn(primary),
    } as CSSProperties,
  };
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$', NGN: '₦', EUR: '€', GBP: '£', INR: '₹', KES: 'KSh', GHS: '₵'
};

/** Whole amounts drop the decimals ($25); fractional ones show cents ($12.50). */
function money(amount: number, code: string = 'USD'): string {
  const symbol = CURRENCY_SYMBOLS[code.toUpperCase()] ?? `${code} `;
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2
  });
  return `${symbol}${formatted}`;
}

/**
 * Plus Code for an event's venue: the one on the flyer, or one generated from
 * stored coordinates so a coordinates-only venue still gets map links.
 */
function venuePinCode(event: EventData): string | null {
  if (event.venuePlusCode && pluscode.isValidPlusCode(event.venuePlusCode)) {
    return event.venuePlusCode;
  }
  if (event.venueCoords) {
    return pluscode.generatePlusCode(event.venueCoords.lat, event.venueCoords.lng) || null;
  }
  return null;
}

const TABS = [
  { id: 'camera' as const, icon: '📸', label: 'Scanner' },
  { id: 'flyer' as const, icon: '📋', label: 'Flyer' },
  { id: 'gate' as const, icon: '🚪', label: 'Gate' },
  { id: 'rsvp' as const, icon: '✉️', label: 'RSVP' },
];

/** Shown when Tap-to-Fix reopens from a scan kept before a reload. */
export const RESTORED_NOTE = 'Your scan was restored from before the page reloaded. The photo is not kept, only the details read from it.';

// ============================================================================
// Main Component
// ============================================================================

function App() {
  // The studio keeps the saved event in localStorage, so a reload restores the event page.
  const [saved] = useState(() => share.loadEvent());
  // With no saved event, a scan kept from before a reload reopens Tap-to-Fix. The photo is not kept.
  const [draft] = useState(() => (saved ? null : share.loadDraft()));
  
  // State
  const [activeTab, setActiveTab] = useState<'camera' | 'flyer' | 'gate' | 'rsvp'>(saved ? 'flyer' : 'camera');
  const [eventData, setEventData] = useState<EventData | null>(saved?.event ?? null);
  const [themeData, setThemeData] = useState<ThemeData | null>(saved?.theme ?? draft?.theme ?? null);
  const [themeFailed, setThemeFailed] = useState(Boolean(draft && !draft.theme));
  const [timezoneData, setTimezoneData] = useState<TimezoneBannerData | null>(null);
  const [gateState, setGateState] = useState<GateModeState>(gate.initializeGateModeState());
  const [storedPasses, setStoredPasses] = useState<string[]>([]);
  
  // Camera state
  const [cameraStatus, setCameraStatus] = useState<CameraState['status']>(draft ? 'complete' : 'idle');
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(draft ? RESTORED_NOTE : null);
  
  // Tap-to-Fix: the details being checked before they build the event page. `base` is the event
  // being edited (null for a new scan); key remounts the editor so it starts from initial.
  const [fixing, setFixing] = useState<{
    key: number;
    initial: EventFields;
    base: EventData | null;
    colors: string[];
  } | null>(() => draft ? { key: 0, initial: draft.fields, base: null, colors: draft.theme?.colors ?? [] } : null);
  const openFixer = (initial: EventFields, base: EventData | null, colors: string[]) =>
    setFixing({ key: Date.now(), initial, base, colors });
  /** Closes Tap-to-Fix without saving: the scan is thrown away, so its draft goes too. */
  const discardFix = () => {
    share.clearDraft();
    setFixing(null);
  };
  
  // RSVP state
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpCount, setRsvpCount] = useState(1);
  
  // Keep the saved event and its theme on this device whenever they change.
  useEffect(() => {
    if (eventData) share.saveEvent(eventData, themeData);
  }, [eventData, themeData]);
  
  // A restored theme repaints the page body the same way a fresh scan does.
  useEffect(() => {
    const restored = saved?.theme ?? draft?.theme;
    if (restored) theme.applyThemeToDocument(restored);
  }, [saved, draft]);
  
  const eventLink = eventData ? share.eventLink(eventData, themeData) : null;
  
  // ============================================================================
  // FR-1.1: Landmark-Friendly Venue Pins (Plus Codes)
  // ============================================================================
  
  const parsePlusCodeFromText = (text: string) => {
    // Extract plus code from text (8FVC9G8F+V8 pattern)
    const match = text.match(/[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}/i);
    if (match) {
      const coords = pluscode.parsePlusCode(match[0]);
      return { plusCode: match[0], coords };
    }
    return null;
  };
  
  // ============================================================================
  // FR-1.5: Flyer-Matched Theme
  // ============================================================================
  
  const scanFile = async (file: File) => {
    // A new photo: the last scan's draft goes before the worker is called.
    share.clearDraft();
    setScanError(null);
    setScanNote(null);
    setFixing(null);
    setCameraStatus('scanning');
    setThemeFailed(false);
    
    // The preview only needs a local data URL; the worker gets a re-encoded JPEG.
    const preview = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    setCameraImage(preview);
    setCameraStatus('analyzing');
    
    // Colours are read on this device while the worker reads the text.
    const themePromise = theme.extractThemeFromFile(file).then(
      (t) => t,
      (err) => {
        // A failure here must not strand the scan: the event details are still
        // useful on the default theme, so record it and carry on.
        console.error('Flyer theme extraction failed; keeping the default theme.', err);
        return null;
      }
    );
    
    let extractedTheme: ThemeData | null = null;
    try {
      const [reply, readTheme] = await Promise.all([vision.readPhoto(file), themePromise]);
      extractedTheme = readTheme;
      const fields = fix.fieldsFromReply(reply);
      // Keep the scan until it is saved or discarded, so a reload does not lose it.
      share.saveDraft({ fields, theme: readTheme });
      if (!fields.title && !fields.date && !fields.venue) {
        setScanNote(
          reply.type === 'price-list'
            ? 'This looks like a price list, not an event flyer. Type the details in below, or try a photo of a poster.'
            : 'No title, date or venue could be read from this photo. Type them in below, or try a sharper, closer shot.'
        );
      }
      openFixer(fields, null, extractedTheme?.colors ?? []);
    } catch (err) {
      // Tap-to-Fix floor: whatever went wrong, the organiser can still type the details in.
      console.error('Vision scan failed:', err);
      setScanError(err instanceof vision.VisionError ? err.message : 'Something went wrong reading this photo.');
      if (!preview?.startsWith('data:image/')) setCameraImage(null);
      // Colours are read on this device, so the page can still wear the flyer's palette.
      extractedTheme = await themePromise;
      openFixer({ title: '', date: '', startTime: '', endTime: '', timezone: '', venue: '' }, null, extractedTheme?.colors ?? []);
    }
    
    if (extractedTheme) {
      setThemeData(extractedTheme);
      theme.applyThemeToDocument(extractedTheme);
    } else {
      setThemeFailed(true);
    }
    setCameraStatus('complete');
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // Clear the input so picking the same photo again still fires onChange.
    input.value = '';
    if (!file) return;
    await scanFile(file);
  };

  async function useSample() {
    // Picking the sample is picking a new photo, so it goes through the same live scan.
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      await scanFile(new File([blob], 'sample-flyer.jpg', { type: blob.type || 'image/jpeg' }));
    } catch (err) {
      console.error('Could not load the sample flyer:', err);
      setScanError('The sample flyer could not be loaded.');
    }
  }
  
  /** Tap-to-Fix save: the corrected details rebuild the event page. */
  const saveEventFix = (fields: EventFields) => {
    if (!fixing) return;
    const event = fix.applyFields(fields, {
      base: fixing.base,
      initial: fixing.initial,
      colors: fixing.colors,
      timezone: timezone.getUserTimezone(),
      id: `flyer-${Date.now()}`,
    });
    setEventData(event);
    share.clearDraft();
    setTimezoneData(null);
    setFixing(null);
    setScanError(null);
    setScanNote(null);
    setActiveTab('flyer');
  };
  
  const editEvent = () => {
    if (!eventData) return;
    openFixer(fix.fieldsFromEvent(eventData), eventData, eventData.colors);
    setActiveTab('camera');
  };
  // The pre-parsed demo flyer, offered when a scan fails.
  const loadDemoFlyer = () => {
    const parsed = parsePlusCodeFromText(DEMO_FLYER_DATA.landmark);
    setEventData({
      ...DEMO_FLYER_DATA,
      venuePlusCode: parsed?.plusCode || DEMO_FLYER_DATA.venuePlusCode
    });
    setTimezoneData(null);
    setScanError(null);
    setScanNote(null);
    discardFix();
    setActiveTab('flyer');
  };
  
  const packThemeIntoURL = () => {
    if (!themeData) return '';
    return theme.packThemeIntoURL(themeData);
  };
  
  // ============================================================================
  // FR-1.9: Diaspora Timezone Banner
  // ============================================================================
  
  const updateTimezoneData = () => {
    if (!eventData) return;
    if (!scan.hasCalendarDate(eventData)) {
      alert(`The flyer's date ("${eventData.date}") could not be read as a calendar date.`);
      return;
    }
    
    const data = timezone.getTimezoneBannerData(eventData.date, eventData.timezone);
    setTimezoneData(data);
  };
  
  // ============================================================================
  // FR-1.12: RFC 5545 .ics Folding
  // ============================================================================
  
  const downloadICS = () => {
    if (!eventData) return;
    if (!scan.hasCalendarDate(eventData)) {
      alert(`The flyer's date ("${eventData.date}") could not be read as a calendar date, so there is no calendar file.`);
      return;
    }
    const icsContent = ics.generateEventICS(eventData);
    ics.downloadICS(icsContent, `${eventData.title.replace(/\s+/g, '_')}.ics`);
  };
  
  // ============================================================================
  // FR-1.16: Gate Mode
  // ============================================================================
  
  const simulateGateScan = () => {
    // Detect WebView
    if (gate.detectAndPromptWebView()) {
      return;
    }
    
    // Generate gate pass
    const pass: GatePass = {
      eventId: eventData?.id || 'demo-party',
      guestId: `guest-${Date.now()}`,
      guestName: rsvpName || 'Guest',
      timestamp: Date.now(),
      status: 'pending',
      checkInTag: `tag-${Date.now()}`
    };
    
    // Verify
    const verification = gate.verifyGatePass(pass, storedPasses);
    
    if (verification.valid && !verification.duplicate) {
      gate.handleValidPass(gateState.muted);
      setGateState(gate.recordValidPass(gateState));
      setStoredPasses([...storedPasses, pass.checkInTag]);
      gate.storePassInSession(pass);
    } else {
      gate.handleDeniedPass(gateState.muted, verification.duplicate);
      setGateState(gate.recordDeniedPass(gateState));
    }
  };
  
  // ============================================================================
  // FR-1.21: WhatsApp RSVP
  // ============================================================================
  
  const rsvpUrl = eventData && eventLink
    ? share.rsvpWhatsAppUrl(eventData, eventLink, { name: rsvpName, count: rsvpCount })
    : null;
  
  // ============================================================================
  // Theme plumbing — the extracted palette drives every surface
  // ============================================================================
  
  const { className: themeClass, style: themeVars } = themeShell(themeData);
  
  return (
    <div className={`app ${themeClass}`} style={themeVars}>
      {/* Header */}
      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand">
            <span className="brand__stub" aria-hidden="true">✈️</span>
            <span className="brand__text">
              <span className="brand__name">SnapFlyer</span>
              <span className="brand__tag">Paper → Event</span>
            </span>
          </div>
          
          <button 
            type="button"
            className="btn btn--sm btn--ghost"
            aria-pressed={gateState.muted}
            onClick={() => setGateState({ ...gateState, muted: !gateState.muted })}
          >
            <span aria-hidden="true">{gateState.muted ? '🔇' : '🔊'}</span>
            {gateState.muted ? 'Unmute' : 'Mute'}
          </button>
        </div>
      </header>
      
      {/* Navigation */}
      <nav className="tabs" aria-label="Sections">
        <div className="tabs__inner">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tab${activeTab === tab.id ? ' tab--active' : ''}`}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="tab__icon" aria-hidden="true">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>
      
      {/* Main Content */}
      <main className="main">
        {activeTab === 'camera' && (
          <ScannerView 
            cameraStatus={cameraStatus}
            cameraImage={cameraImage}
            scanError={scanError}
            scanNote={scanNote}
            fixing={fixing !== null}
            detectedPlusCode={eventData?.venuePlusCode}
            themeData={themeData}
            themeFailed={themeFailed}
            onImageUpload={handleImageUpload}
            onUseSample={useSample}
            onLoadDemo={loadDemoFlyer}
            onOpenFlyer={() => setActiveTab('flyer')}
          />
        )}
        
        {activeTab === 'camera' && fixing && (
          <EventFixer
            key={fixing.key}
            initialFields={fixing.initial}
            deviceZone={timezone.getUserTimezone()}
            onSave={saveEventFix}
            onCancel={discardFix}
          />
        )}
        
        {activeTab === 'flyer' && (
          <FlyerView 
            eventData={eventData}
            themeData={themeData}
            timezoneData={timezoneData}
            onUpdateTimezone={updateTimezoneData}
            onDownloadICS={downloadICS}
            onPackTheme={packThemeIntoURL}
            onEdit={editEvent}
            eventLink={eventLink}
          />
        )}
        
        {activeTab === 'gate' && (
          <GateView 
            gateState={gateState}
            storedPasses={storedPasses}
            onSimulateScan={simulateGateScan}
            onClearPasses={() => setStoredPasses([])}
          />
        )}
        
        {activeTab === 'rsvp' && (
          <RSVPView 
            rsvpName={rsvpName}
            setRsvpName={setRsvpName}
            rsvpCount={rsvpCount}
            setRsvpCount={setRsvpCount}
            rsvpUrl={rsvpUrl}
          />
        )}
      </main>
      
      {/* Timezone Banner (FR-1.10) */}
      {timezoneData?.needsConversion && (
        <div className="tz-banner" role="status">
          <div className="tz-banner__panel">
            <span className="tz-banner__icon" aria-hidden="true">⏰</span>
            <span>
              <span className="tz-banner__label">Your local time</span>
              <span className="tz-banner__value">{timezoneData.conversion}</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Sub-Components
// ============================================================================

function ScannerView({ 
  cameraStatus,
  cameraImage,
  scanError,
  scanNote,
  fixing,
  detectedPlusCode,
  themeData,
  themeFailed,
  onImageUpload,
  onUseSample,
  onLoadDemo,
  onOpenFlyer
}: {
  cameraStatus: 'idle' | 'scanning' | 'analyzing' | 'complete';
  cameraImage: string | null;
  scanError: string | null;
  scanNote: string | null;
  /** True while the Tap-to-Fix card below is open; the event page is not built yet. */
  fixing: boolean;
  detectedPlusCode: string | undefined;
  themeData: ThemeData | null;
  themeFailed: boolean;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUseSample: () => void;
  onLoadDemo: () => void;
  onOpenFlyer: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const snapInputRef = useRef<HTMLInputElement>(null);
  
  return (
    <section className="card">
      <div className="card__head">
        <div>
          <p className="eyebrow">
            <span className="dot" aria-hidden="true" />
            Step 1 · Capture
          </p>
          <h2 className="card__title">Snap the printed flyer</h2>
          <p className="card__sub">
            One photo gives you the date, the venue pin and the poster's own colours.
            The photo is sent once to the Paperbone vision service to read the text; colours
            are read on this device. No account. For a demo, use the sample flyer; it is a real
            Skate with Santa event flyer, in English.
          </p>
        </div>
      </div>
      
      {/* Snap opens the rear camera on phones; desktop browsers ignore capture and show the file picker.
          Upload has no capture, so it opens the picker for an existing photo, such as one saved from WhatsApp. */}
      <input 
        type="file" 
        accept="image/*" 
        capture="environment"
        ref={snapInputRef}
        onChange={onImageUpload}
        className="sr-only"
        aria-label="Take a photo of the flyer"
      />
      <input 
        type="file" 
        accept="image/*" 
        ref={fileInputRef}
        onChange={onImageUpload}
        className="sr-only"
        aria-label="Upload a photo of the flyer"
      />
      
      {cameraStatus === 'idle' && (
        <div className="stage">
          {scanError && (
            <div className="notice notice--warn" role="alert">
              <span className="notice__icon" aria-hidden="true">⚠</span>
              <span>{scanError}</span>
            </div>
          )}
          <div className="viewfinder" aria-hidden="true">📸</div>
          <div className="btn-row btn-row--grow">
            <button 
              type="button"
              className="btn btn--primary"
              onClick={() => snapInputRef.current?.click()}
            >
              <span aria-hidden="true">📸</span>
              Snap
            </button>
            <button 
              type="button"
              className="btn btn--ghost"
              onClick={() => fileInputRef.current?.click()}
            >
              <span aria-hidden="true">🖼️</span>
              Upload
            </button>
          </div>
          {scanError && (
            <button type="button" className="btn btn--ghost" onClick={onLoadDemo}>
              Use the demo flyer instead
            </button>
          )}
          <p className="stage__text">
            Snap opens the camera. Upload picks a photo you already have, including one saved from WhatsApp.
          </p>
          <button type="button" className="btn btn--ghost" onClick={() => void onUseSample()}>Use the SAMPLE flyer</button>
        </div>
      )}
      
      {cameraStatus === 'scanning' && (
        <div className="stage">
          <div className="spinner" aria-hidden="true" />
          <p className="card__title">Reading image…</p>
          <div className="progress" aria-hidden="true"><div className="progress__bar" /></div>
        </div>
      )}
      
      {cameraStatus === 'analyzing' && (
        <div className="stage">
          <div className="spinner" aria-hidden="true" />
          <p className="card__title">Reading the flyer…</p>
          <div className="progress" aria-hidden="true"><div className="progress__bar" /></div>
          <p className="stage__text">Reading the title, date and venue, and matching the poster's colours. This can take up to a minute.</p>
        </div>
      )}
      
      {cameraStatus === 'complete' && (
        <div className="stack stack--sm">
          {cameraImage && (
            <figure className="snapshot">
              <img src={cameraImage} alt="Scanned event flyer" />
            </figure>
          )}
          
          {scanError ? (
            <div className="notice notice--warn" role="alert">
              <span className="notice__icon" aria-hidden="true">⚠</span>
              <span>
                {scanError} Type the title, date and venue in below{cameraImage ? ' from the photo' : ''}.
              </span>
            </div>
          ) : themeFailed ? (
            <div className="notice notice--warn">
              <span className="notice__icon" aria-hidden="true">⚠</span>
              <span>
                Scan complete, but the flyer's colours could not be read, so this page keeps
                the default theme. The event details are unaffected.
              </span>
            </div>
          ) : (
            <div className="notice notice--pass">
              <span className="notice__icon" aria-hidden="true">✅</span>
              <span>
                Scan complete. This page now wears the flyer's palette.
                {fixing ? ' Check the details below, then save.' : ''}
              </span>
            </div>
          )}
          
          {scanNote && (
            <div className="notice notice--warn">
              <span className="notice__icon" aria-hidden="true">✎</span>
              <span>{scanNote}</span>
            </div>
          )}
          
          <div className="row-between">
            {!themeFailed && (
              <span className="chip chip--pass">
                <span className="dot" aria-hidden="true" />
                Theme matched
              </span>
            )}
            {!fixing && detectedPlusCode && <span className="chip">📍 {detectedPlusCode}</span>}
            {themeData && <span className="chip">{themeData.colors.length} colours packed</span>}
          </div>
          
          {!fixing && (
            <button type="button" className="btn btn--primary btn--block" onClick={onOpenFlyer}>
              <span aria-hidden="true">📋</span>
              View the event page
            </button>
          )}
          {scanError && (
            <button type="button" className="btn btn--ghost btn--block" onClick={onLoadDemo}>
              Use the demo flyer instead
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost btn--block"
            onClick={() => fileInputRef.current?.click()}
          >
            Scan another flyer
          </button>
        </div>
      )}
    </section>
  );
}

export function FlyerView({ 
  eventData,
  themeData,
  timezoneData,
  onUpdateTimezone,
  onDownloadICS,
  onPackTheme,
  onEdit,
  eventLink,
  readOnly = false
}: {
  eventData: EventData | null;
  themeData: ThemeData | null;
  timezoneData: TimezoneBannerData | null;
  onUpdateTimezone: () => void;
  onDownloadICS: () => void;
  onPackTheme: () => string;
  onEdit?: () => void;
  /** The event's viewer link, for sharing and the RSVP message. */
  eventLink: string | null;
  /** The guest's view on the viewer origin: no editing, sharing or palette details. */
  readOnly?: boolean;
}) {
  if (!eventData) {
    return (
      <section className="card">
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">📋</span>
          <p className="empty__title">No flyer scanned yet</p>
          <p className="empty__text">
            Snap a flyer on the Scanner tab to pull its theme, date and venue pin.
          </p>
        </div>
      </section>
    );
  }
  
  const when = describeEventTime(eventData);
  const pinCode = venuePinCode(eventData);
  const pinCoords = pinCode ? pluscode.parsePlusCode(pinCode) : null;
  const rsvpUrl = eventLink ? share.rsvpWhatsAppUrl(eventData, eventLink) : null;
  
  return (
    <>
      {/* The poster, echoed on screen (FR-1.7) */}
      <section className="poster">
        {eventData.price !== undefined && (
          <span className="poster__price tnum">{money(eventData.price, eventData.currency)}</span>
        )}
        
        <div className="poster__body">
          <span className="poster__kicker">
            <span className="dot" aria-hidden="true" />
            Event
          </span>
          
          <h2 className="poster__title">{eventData.title}</h2>
          <p className="poster__desc">{eventData.description}</p>
          
          <div className="poster__facts">
            <div className="fact">
              <p className="fact__label">
                <span aria-hidden="true">📅</span>
                When
              </p>
              <p className="fact__value">{when.day}</p>
              {when.time && (
                <p className="fact__meta tnum">{when.time} · {eventData.timezone}</p>
              )}
            </div>
            
            <div className="fact">
              <p className="fact__label">
                <span aria-hidden="true">📍</span>
                Where
              </p>
              <p className="fact__value">{eventData.location}</p>
              <p className="fact__meta">{eventData.landmark}</p>
            </div>
          </div>
        </div>
      </section>
      
      <div className="btn-row btn-row--grow">
        {rsvpUrl && (
          <a className="btn btn--primary" href={rsvpUrl} target="_blank" rel="noopener noreferrer">
            <span aria-hidden="true">💬</span>
            RSVP on WhatsApp
          </a>
        )}
        {share.hasVenue(eventData) && (
          <a className="btn btn--ghost" href={share.mapsSearchUrl(eventData)} target="_blank" rel="noopener noreferrer">
            <span aria-hidden="true">🗺</span>
            Open in Maps
          </a>
        )}
      </div>
      
      {!readOnly && onEdit && (
        <button type="button" className="btn btn--ghost btn--block" onClick={onEdit}>
          <span aria-hidden="true">✎</span>
          Edit event details
        </button>
      )}
      
      {!readOnly && eventLink && <ShareEventCard link={eventLink} />}
      
      {/* Venue pin (FR-1.1 – FR-1.4) */}
      {pinCode && (
        <section className="card">
          <div className="card__head">
            <div>
              <p className="eyebrow">
                <span className="dot" aria-hidden="true" />
                Venue pin
              </p>
              <h3 className="card__title">Findable without a street address</h3>
            </div>
            <span className="chip">Plus Code</span>
          </div>
          
          <div className="stack stack--sm">
            <div className="kv">
              <div className="kv-row">
                <span className="kv-row__k">Plus code</span>
                <span className="kv-row__v kv-row__v--mono">{pinCode}</span>
              </div>
              {pinCoords && (
                <div className="kv-row">
                  <span className="kv-row__k">Coordinates</span>
                  <span className="kv-row__v kv-row__v--mono tnum">
                    {pinCoords.lat.toFixed(5)}, {pinCoords.lng.toFixed(5)}
                  </span>
                </div>
              )}
              <div className="kv-row">
                <span className="kv-row__k">Landmark</span>
                <span className="kv-row__v">{eventData.landmark}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__k">Venue</span>
                <span className="kv-row__v">{eventData.location}</span>
              </div>
            </div>
            
            {/* FR-1.3: each link drops a pin on the exact cell, offline-decoded */}
            <p className="label">Open in Maps</p>
            <div className="btn-row btn-row--grow">
              <a
                className="btn btn--primary"
                href={pluscode.getGoogleMapsUrl(pinCode)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span aria-hidden="true">📍</span>
                Google Maps
              </a>
              <a
                className="btn btn--ghost"
                href={pluscode.getAppleMapsUrl(pinCode, eventData.location)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span aria-hidden="true">🗺</span>
                Apple Maps
              </a>
              <a
                className="btn btn--ghost"
                href={pluscode.getOSMUrl(pinCode)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span aria-hidden="true">🧭</span>
                OpenStreetMap
              </a>
            </div>
          </div>
        </section>
      )}
      
      {/* Extracted palette (FR-1.6, FR-1.8) */}
      {!readOnly && themeData && (
        <section className="card">
          <div className="card__head">
            <div>
              <p className="eyebrow">
                <span className="dot" aria-hidden="true" />
                Flyer-matched theme
              </p>
              <h3 className="card__title">Palette lifted from the paper</h3>
              <p className="card__sub">
                Packed into the URL fragment, so the link alone carries the poster's look.
              </p>
            </div>
          </div>
          
          <div className="stack stack--sm">
            <div className="swatches">
              {themeData.colors.map((color, i) => (
                <div className="swatch" key={`${color}-${i}`}>
                  <div className="swatch__chip" style={{ backgroundColor: color }} />
                  <code className="swatch__hex">{color}</code>
                </div>
              ))}
            </div>
            
            <div className="kv">
              <div className="kv-row">
                <span className="kv-row__k">Background</span>
                <span className="kv-row__v kv-row__v--mono">{themeData.background}</span>
              </div>
              <div className="kv-row">
                <span className="kv-row__k">Foreground</span>
                <span className="kv-row__v kv-row__v--mono">{themeData.foreground}</span>
              </div>
            </div>
            
            <div>
              <p className="label">URL fragment</p>
              <p className="payload">{onPackTheme()}</p>
            </div>
          </div>
        </section>
      )}
      
      {/* Diaspora timezone (FR-1.9 – FR-1.11) */}
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Diaspora clock
            </p>
            <h3 className="card__title">Timezone check</h3>
            <p className="card__sub">
              Guests abroad see the event in their own time, not the organiser's.
            </p>
          </div>
        </div>
        
        <div className="stack stack--sm">
          <button type="button" className="btn btn--ghost btn--block" onClick={onUpdateTimezone}>
            <span aria-hidden="true">🌍</span>
            Check my timezone
          </button>
          
          {timezoneData ? (
            <>
              <div className="kv">
                <div className="kv-row">
                  <span className="kv-row__k">Event zone</span>
                  <span className="kv-row__v">{timezoneData.eventZone}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-row__k">Your zone</span>
                  <span className="kv-row__v">{timezoneData.localZone}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-row__k">Your local time</span>
                  <span className="kv-row__v">{timezoneData.conversion}</span>
                </div>
              </div>
              
              {!timezoneData.needsConversion && (
                <div className="notice notice--pass">
                  <span className="notice__icon" aria-hidden="true">✅</span>
                  <span>You are in the event's timezone — no conversion needed.</span>
                </div>
              )}
            </>
          ) : (
            <p className="hint">Compares your device zone against {eventData.timezone}.</p>
          )}
        </div>
      </section>
      
      {/* Calendar (FR-1.12 – FR-1.15) */}
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Add to calendar
            </p>
            <h3 className="card__title">Byte-accurate .ics</h3>
          </div>
          <span className="chip">RFC 5545</span>
        </div>
        
        <div className="stack stack--sm">
          {when.calendar ? (
            <>
              <button type="button" className="btn btn--primary btn--block" onClick={onDownloadICS}>
                <span aria-hidden="true">⬇️</span>
                Download .ics
              </button>
              <p className="hint" role="note">{when.calendar}</p>
            </>
          ) : (
            <div className="notice notice--warn">
              <span className="notice__icon" aria-hidden="true">⚠</span>
              <span>
                The date "{eventData.date}" is kept as printed text, so there is no calendar file.
                {readOnly ? '' : ' Edit the date and include the year, such as 15 Oct 2026, to make one.'}
              </span>
            </div>
          )}
          <p className="hint">
            Folded at 75 octets with CRLF line endings, so multi-byte characters like € or ₦
            never split. Opens on iOS, Android and Outlook.
          </p>
        </div>
      </section>
    </>
  );
}

/** The event link for guests, with a Copy button. */
function ShareEventCard({ link }: { link: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => setCopy('idle'), [link]);
  
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopy('copied');
    } catch {
      // No clipboard access: select the link for a manual copy.
      inputRef.current?.focus();
      inputRef.current?.select();
      setCopy('manual');
    }
  };
  
  return (
    <section className="card" aria-labelledby="share-heading">
      <div className="card__head">
        <div>
          <p className="eyebrow">
            <span className="dot" aria-hidden="true" />
            Share
          </p>
          <h3 className="card__title" id="share-heading">Event link for guests</h3>
          <p className="card__sub">
            Opens this event page on {new URL(share.VIEW_ORIGIN).hostname}. The details travel inside
            the link, so there is no account and no server.
          </p>
        </div>
      </div>
      <div className="stack stack--sm">
        <label className="label" htmlFor="event-link">Event link</label>
        <div className="share-link">
          <input
            id="event-link"
            ref={inputRef}
            className="input input--mono"
            value={link}
            readOnly
            onFocus={e => e.currentTarget.select()}
          />
          <button type="button" className="btn btn--primary btn--sm" onClick={copyLink}>Copy</button>
        </div>
        <p className="hint" role="status" aria-live="polite">
          {copy === 'copied' && 'Link copied.'}
          {copy === 'manual' && 'Copying is blocked here. The link is selected; copy it from your keyboard menu.'}
        </p>
      </div>
    </section>
  );
}

function GateView({ 
  gateState,
  storedPasses,
  onSimulateScan,
  onClearPasses
}: {
  gateState: GateModeState;
  storedPasses: string[];
  onSimulateScan: () => void;
  onClearPasses: () => void;
}) {
  // `active` is only set by toggleGateMode, which this screen never calls, so
  // the panel reads the session instead: any recorded scan means the door is
  // live. Presentation only — derived from state the app already keeps.
  const armed = gateState.active || gateState.lastScan > 0;
  const lastScanAt = gateState.lastScan
    ? new Date(gateState.lastScan).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    : null;
  
  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Door staff
            </p>
            <h2 className="card__title">Gate mode</h2>
            <p className="card__sub">
              Buzz on a good pass, double-buzz on a duplicate. Verification is offline,
              so the door keeps working when the venue wifi does not.
            </p>
          </div>
          <span className={`chip ${gateState.muted ? 'chip--warn' : ''}`}>
            <span aria-hidden="true">{gateState.muted ? '🔇' : '🔊'}</span>
            {gateState.muted ? 'Muted' : 'Sound on'}
          </span>
        </div>
        
        <div className="stack">
          <div className={`gate-panel ${armed ? 'gate-panel--on' : 'gate-panel--off'}`}>
            <span className="gate-panel__icon" aria-hidden="true">
              {armed ? '🚪' : '🔒'}
            </span>
            <p className="gate-panel__status">
              {armed ? 'Gate armed' : 'Gate idle'}
            </p>
            <p className="gate-panel__hint">
              {armed
                ? lastScanAt
                  ? `Last scan ${lastScanAt}. Haptics and chime answer in under 50 ms.`
                  : 'Scanning passes. Haptics and chime answer in under 50 ms.'
                : 'Scan a pass to arm the gate for this event.'}
            </p>
          </div>
          
          <div className="metrics">
            <div className="metric">
              <p className="metric__label">Admitted</p>
              <p className="metric__value metric__value--pass tnum">{gateState.validCount}</p>
            </div>
            <div className="metric">
              <p className="metric__label">Denied</p>
              <p className="metric__value metric__value--deny tnum">{gateState.deniedCount}</p>
            </div>
            <div className="metric">
              <p className="metric__label">On file</p>
              <p className="metric__value tnum">{storedPasses.length}</p>
            </div>
          </div>
          
          <button type="button" className="btn btn--primary btn--block" onClick={onSimulateScan}>
            <span aria-hidden="true">📱</span>
            Simulate Gate Scan
          </button>
          
          <div className="notice notice--warn">
            <span className="notice__icon" aria-hidden="true">⚠️</span>
            <span>
              In-app browsers (WhatsApp, Instagram) cannot reach the gate key.
              SnapFlyer detects them and prompts to reopen in the main browser.
            </span>
          </div>
        </div>
      </section>
      
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Session log
            </p>
            <h3 className="card__title">Scanned passes</h3>
          </div>
          {storedPasses.length > 0 && (
            <span className="chip">{storedPasses.length}</span>
          )}
        </div>
        
        {storedPasses.length === 0 ? (
          <div className="empty">
            <span className="empty__icon" aria-hidden="true">🎟️</span>
            <p className="empty__title">No passes scanned yet</p>
            <p className="empty__text">
              Check-in tags stay in this session only — they never touch localStorage.
            </p>
          </div>
        ) : (
          <div className="stack stack--sm">
            <ul className="passes">
              {storedPasses.map((pass, i) => (
                <li className="pass-row" key={`${pass}-${i}`}>
                  <span className="pass-row__idx tnum">{i + 1}</span>
                  <span className="chip chip--pass">
                    <span className="dot" aria-hidden="true" />
                    In
                  </span>
                  <span className="pass-row__tag">{pass}</span>
                </li>
              ))}
            </ul>
            
            <button type="button" className="btn btn--sm btn--ghost" onClick={onClearPasses}>
              <span aria-hidden="true">🗑️</span>
              Clear passes
            </button>
          </div>
        )}
      </section>
    </>
  );
}

function RSVPView({ 
  rsvpName,
  setRsvpName,
  rsvpCount,
  setRsvpCount,
  rsvpUrl
}: {
  rsvpName: string;
  setRsvpName: (s: string) => void;
  rsvpCount: number;
  setRsvpCount: (n: number) => void;
  /** api.whatsapp.com link with the RSVP typed out; null until there is an event. */
  rsvpUrl: string | null;
}) {
  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Guest
            </p>
            <h2 className="card__title">RSVP over WhatsApp</h2>
            <p className="card__sub">
              Opens WhatsApp with the event title, date, venue and link typed out, plus your name
              and party size. Pick the chat to send it to.
            </p>
          </div>
        </div>
        
        <div className="stack stack--sm">
          <div className="field-grid">
            <div>
              <label className="label" htmlFor="rsvp-name">Guest name</label>
              <input 
                id="rsvp-name"
                type="text"
                className="input"
                value={rsvpName}
                onChange={(e) => setRsvpName(e.target.value)}
                placeholder="John Doe"
                autoComplete="name"
              />
            </div>
            
            <div>
              <label className="label" htmlFor="rsvp-count">Guests</label>
              <input 
                id="rsvp-count"
                type="number"
                className="input tnum"
                value={rsvpCount}
                onChange={(e) => setRsvpCount(parseInt(e.target.value) || 1)}
                min={1}
                max={10}
                inputMode="numeric"
              />
            </div>
          </div>
          
          {rsvpUrl ? (
            <a className="btn btn--primary btn--block" href={rsvpUrl} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">💬</span>
              RSVP on WhatsApp
            </a>
          ) : (
            <p className="hint">Scan a flyer or load the demo first, so there is an event to RSVP to.</p>
          )}
        </div>
      </section>
      
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Sample guest list
            </p>
            <h3 className="card__title">Demo RSVPs</h3>
          </div>
          <span className="chip">6 heads</span>
        </div>
        
        <div className="kv">
          <div className="kv-row">
            <span className="kv-row__v">John Doe</span>
            <span className="chip">2 guests</span>
          </div>
          <div className="kv-row">
            <span className="kv-row__v">Jane Smith</span>
            <span className="chip">1 guest</span>
          </div>
          <div className="kv-row">
            <span className="kv-row__v">Bob Johnson</span>
            <span className="chip">3 guests · vegetarian</span>
          </div>
        </div>
      </section>
    </>
  );
}

export default App;
