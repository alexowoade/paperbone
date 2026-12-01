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

import { useState, useRef } from 'react';
import type { CSSProperties } from 'react';
import * as pluscode from './utils/pluscode.js';
import * as timezone from './utils/timezone.js';
import * as ics from './utils/ics.js';
import * as theme from './utils/theme.js';
import * as gate from './utils/gate.js';
import * as rsvp from './utils/rsvp.js';
import * as vision from './utils/vision.js';
import * as scan from './utils/scan.js';
import * as fix from './utils/tap-to-fix.js';
import { EventFixer } from './TapToFix.js';
import type { EventFields } from './utils/tap-to-fix.js';
import type { GateModeState } from './utils/gate.js';
import type { EventData, GatePass, ThemeData, CameraState, TimezoneBannerData } from './types.js';
import './styles.css';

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

/** Human-readable event date in the event's own timezone. */
function formatEventDate(iso: string, zone: string): { day: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: iso, time: '' };
  
  try {
    return {
      day: date.toLocaleDateString('en-US', {
        timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
      }),
      time: date.toLocaleTimeString('en-US', {
        timeZone: zone, hour: 'numeric', minute: '2-digit'
      })
    };
  } catch {
    return { day: date.toDateString(), time: date.toTimeString().slice(0, 5) };
  }
}

const TABS = [
  { id: 'camera' as const, icon: '📸', label: 'Scanner' },
  { id: 'flyer' as const, icon: '📋', label: 'Flyer' },
  { id: 'gate' as const, icon: '🚪', label: 'Gate' },
  { id: 'rsvp' as const, icon: '✉️', label: 'RSVP' },
];

// ============================================================================
// Main Component
// ============================================================================

function App() {
  // State
  const [activeTab, setActiveTab] = useState<'camera' | 'flyer' | 'gate' | 'rsvp'>('camera');
  const [eventData, setEventData] = useState<EventData | null>(null);
  const [themeData, setThemeData] = useState<ThemeData | null>(null);
  const [themeFailed, setThemeFailed] = useState(false);
  const [timezoneData, setTimezoneData] = useState<TimezoneBannerData | null>(null);
  const [gateState, setGateState] = useState<GateModeState>(gate.initializeGateModeState());
  const [storedPasses, setStoredPasses] = useState<string[]>([]);
  
  // Camera state
  const [cameraStatus, setCameraStatus] = useState<CameraState['status']>('idle');
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  
  // Tap-to-Fix: the details being checked before they build the event page. ase is the event
  // being edited (null for a new scan); key remounts the editor so it starts from initial.
  const [fixing, setFixing] = useState<{
    key: number;
    initial: EventFields;
    base: EventData | null;
    colors: string[];
  } | null>(null);
  const openFixer = (initial: EventFields, base: EventData | null, colors: string[]) =>
    setFixing({ key: Date.now(), initial, base, colors });
  
  // RSVP state
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpCount, setRsvpCount] = useState(1);
  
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
  
  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // Clear the input so picking the same photo again still fires onChange.
    input.value = '';
    if (!file) return;
    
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
      openFixer({ title: '', date: '', venue: '' }, null, extractedTheme?.colors ?? []);
    }
    
    if (extractedTheme) {
      setThemeData(extractedTheme);
      theme.applyThemeToDocument(extractedTheme);
    } else {
      setThemeFailed(true);
    }
    setCameraStatus('complete');
  };
  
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
    setFixing(null);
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
  
  const generateRSVP = () => {
    if (!eventData) return;
    
    const rsvpData = rsvp.generateRSVP(rsvpName, rsvpCount);
    
    // Generate WhatsApp message
    const waMessage = rsvp.generateWhatsAppRSVPMessage(eventData, rsvpData);
    const waLink = `https://wa.me/1234567890?text=${encodeURIComponent(waMessage)}`;
    
    // Generate check-in tag
    const tag = rsvp.generateRSVPVerificationTag(rsvpData, eventData.id, 'demo-key');
    
    alert(`RSVP generated! Check-in tag: ${tag}\nWhatsApp link: ${waLink}`);
  };
  
  // ============================================================================
  // Theme plumbing — the extracted palette drives every surface
  // ============================================================================
  
  const background = themeData?.background || '#190b26';
  const foreground = themeData?.foreground || '#fdf4ff';
  const accents = themeData ? theme.pickAccents(themeData) : null;
  const primary = accents?.primary || '#e879f9';
  const secondary = accents?.secondary || '#fb923c';
  // Light surfaces when the text is darker than the page, dark otherwise. The
  // translucent surface recipes and opacity tiers assume this pairing.
  const isLightTheme = luminanceOf(background) > luminanceOf(foreground);
  
  const themeVars = {
    '--theme-background': background,
    '--theme-foreground': foreground,
    '--theme-primary': primary,
    '--theme-secondary': secondary,
    '--primary-ink': inkOn(primary)
  } as CSSProperties;
  
  return (
    <div className={`app ${isLightTheme ? 'theme--light' : 'theme--dark'}`} style={themeVars}>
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
            onLoadDemo={loadDemoFlyer}
            onOpenFlyer={() => setActiveTab('flyer')}
          />
        )}
        
        {activeTab === 'camera' && fixing && (
          <EventFixer
            key={fixing.key}
            initialFields={fixing.initial}
            onSave={saveEventFix}
            onCancel={() => setFixing(null)}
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
            onGenerateRSVP={generateRSVP}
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
  onLoadDemo: () => void;
  onOpenFlyer: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  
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
            are read on this device. No account.
          </p>
        </div>
      </div>
      
      <input 
        type="file" 
        accept="image/*" 
        ref={fileInputRef}
        onChange={onImageUpload}
        className="sr-only"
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
          <button 
            type="button"
            className="btn btn--primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <span aria-hidden="true">📸</span>
            Snap Flyer
          </button>
          {scanError && (
            <button type="button" className="btn btn--ghost" onClick={onLoadDemo}>
              Use the demo flyer instead
            </button>
          )}
          <p className="stage__text">
            Works with WhatsApp-compressed photos and poorly lit party posters.
          </p>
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

function FlyerView({ 
  eventData,
  themeData,
  timezoneData,
  onUpdateTimezone,
  onDownloadICS,
  onPackTheme,
  onEdit
}: {
  eventData: EventData | null;
  themeData: ThemeData | null;
  timezoneData: TimezoneBannerData | null;
  onUpdateTimezone: () => void;
  onDownloadICS: () => void;
  onPackTheme: () => string;
  onEdit: () => void;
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
  
  const when = formatEventDate(eventData.date, eventData.timezone);
  const pinCode = venuePinCode(eventData);
  const pinCoords = pinCode ? pluscode.parsePlusCode(pinCode) : null;
  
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
      
      <button type="button" className="btn btn--ghost btn--block" onClick={onEdit}>
        <span aria-hidden="true">✎</span>
        Edit title, date or venue
      </button>
      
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
      {themeData && (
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
          <button type="button" className="btn btn--primary btn--block" onClick={onDownloadICS}>
            <span aria-hidden="true">⬇️</span>
            Download .ics
          </button>
          <p className="hint">
            Folded at 75 octets with CRLF line endings, so multi-byte characters like € or ₦
            never split. Runs 2 hours when the flyer gives no end time. Opens on iOS,
            Android and Outlook.
          </p>
        </div>
      </section>
    </>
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
  onGenerateRSVP
}: {
  rsvpName: string;
  setRsvpName: (s: string) => void;
  rsvpCount: number;
  setRsvpCount: (n: number) => void;
  onGenerateRSVP: () => void;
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
              Sends a signed check-in tag the door can verify offline. The tag survives
              WhatsApp's image compression.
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
          
          <button type="button" className="btn btn--primary btn--block" onClick={onGenerateRSVP}>
            <span aria-hidden="true">📤</span>
            Generate RSVP & Check-In Tag
          </button>
          
          <p className="hint">Signed with the core integrity module — HMAC-SHA-256.</p>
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
