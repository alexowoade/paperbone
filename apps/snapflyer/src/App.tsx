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

import { createRoot } from 'react-dom/client';
import { useState, useRef } from 'react';
import * as pluscode from './utils/pluscode.js';
import * as timezone from './utils/timezone.js';
import * as ics from './utils/ics.js';
import * as theme from './utils/theme.js';
import * as gate from './utils/gate.js';
import * as rsvp from './utils/rsvp.js';
import type { EventData, RSVP, ThemeData, CameraState, GateModeState } from './types.js';

// ============================================================================
// Demo Data
// ============================================================================

const DEMO_FLYER_DATA: EventData = {
  id: 'demo-party',
  title: 'Tech Meetup Celebration',
  date: '2026-12-20T18:00:00+01:00',
  timezone: 'Africa/Lagos',
  location: 'Co-Creation Hub, Lagos',
  venuePlusCode: '8FVC9G8F+V8',
  landmark: 'Near Eko Hotel & Suites',
  description: 'Monthly tech meetup with talks on AI, blockchain, and web development.',
  colors: ['#0f3460', '#16213e', '#1a1a2e'],
  price: 2500
};

// ============================================================================
// Main Component
// ============================================================================

function App() {
  // State
  const [activeTab, setActiveTab] = useState<'camera' | ' flyer' | 'gate' | 'rsvp'>('camera');
  const [eventData, setEventData] = useState<EventData | null>(null);
  const [themeData, setThemeData] = useState<ThemeData | null>(null);
  const [timezoneData, setTimezoneData] = useState<timezone.TimezoneBannerData | null>(null);
  const [gateState, setGateState] = useState<GateModeState>(gate.initializeGateModeState());
  const [storedPasses, setStoredPasses] = useState<string[]>([]);
  
  // Camera state
  const [cameraStatus, setCameraStatus] = useState<CameraState['status']>('idle');
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  
  // RSVP state
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpCount, setRsvpCount] = useState(1);
  
  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // ============================================================================
  // FR-1.1: Landmark-Friendly Venue Pins (Plus Codes)
  // ============================================================================
  
  const parsePlusCodeFromText = (text: string) => {
    // Extract plus code from text (8FVC9G8F+V8 pattern)
    const match = text.match(/[23456789CFGHJMPQRVWX]{6}\+[23456789CFGHJMPQRVWX]{2}/i);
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
    const file = event.target.files?.[0];
    if (!file) return;
    
    setCameraStatus('scanning');
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      setCameraImage(e.target?.result as string);
      setCameraStatus('analyzing');
      
      // Extract theme
      const extractedTheme = await theme.extractThemeFromFile(file);
      setThemeData(extractedTheme);
      theme.applyThemeToDocument(extractedTheme);
      
      // Simulate event parsing
      setTimeout(() => {
        const parsed = parsePlusCodeFromText(DEMO_FLYER_DATA.landmark);
        setEventData({
          ...DEMO_FLYER_DATA,
          venuePlusCode: parsed?.plusCode || DEMO_FLYER_DATA.venuePlusCode
        });
        setCameraStatus('complete');
      }, 1500);
    };
    
    reader.readAsDataURL(file);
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
    
    const data = timezone.getTimezoneBannerData(eventData.date, eventData.timezone);
    setTimezoneData(data);
  };
  
  // ============================================================================
  // FR-1.12: RFC 5545 .ics Folding
  // ============================================================================
  
  const downloadICS = () => {
    if (!eventData) return;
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
    const pass: gate.GatePass = {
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
  // Render
  // ============================================================================
  
  return (
    <div style={{ minHeight: '100vh', background: themeData?.background || '#0f3460', color: themeData?.foreground || '#fff', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <header style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: themeData?.colors?.[0] || '#16213e' }}>
        <h1 style={{ margin: 0, fontSize: '1.5rem' }}>✈️ SnapFlyer</h1>
        <button 
          onClick={() => setGateState({ ...gateState, muted: !gateState.muted })}
          style={{ background: 'transparent', border: '1px solid #fff', color: '#fff', padding: '4px 12px', borderRadius: '4px', cursor: 'pointer' }}
        >
          🔇 {gateState.muted ? 'Unmute' : 'Mute'}
        </button>
      </header>
      
      {/* Navigation */}
      <nav style={{ background: themeData?.colors?.[1] || '#0f3460', padding: '0.5rem', display: 'flex', gap: '1rem', justifyContent: 'center' }}>
        <button 
          onClick={() => setActiveTab('camera')}
          style={{ background: activeTab === 'camera' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          📸 Scanner
        </button>
        <button 
          onClick={() => setActiveTab('flyer')}
          style={{ background: activeTab === 'flyer' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          📋 Flyer
        </button>
        <button 
          onClick={() => setActiveTab('gate')}
          style={{ background: activeTab === 'gate' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          🚪 Gate
        </button>
        <button 
          onClick={() => setActiveTab('rsvp')}
          style={{ background: activeTab === 'rsvp' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          ✉️ RSVP
        </button>
      </nav>
      
      {/* Main Content */}
      <main style={{ padding: '1rem', maxWidth: '800px', margin: '0 auto' }}>
        {activeTab === 'camera' && (
          <ScannerView 
            cameraStatus={cameraStatus}
            cameraImage={cameraImage}
            onImageUpload={handleImageUpload}
            onParsePlusCode={parsePlusCodeFromText}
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
          />
        )}
        
        {activeTab === 'gate' && (
          <GateView 
            gateState={gateState}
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
      
      {/* Timezone Banner */}
      {timezoneData?.needsConversion && (
        <div style={{ background: '#f59e0b', color: '#000', padding: '0.75rem', textAlign: 'center' }}>
          ⏰ <strong>Local Time:</strong> {timezoneData.conversion}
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
  onImageUpload,
  onParsePlusCode
}: {
  cameraStatus: 'idle' | 'scanning' | 'analyzing' | 'complete';
  cameraImage: string | null;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onParsePlusCode: (s: string) => { plusCode: string; coords: { lat: number; lng: number } } | null;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  return (
    <div>
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 1rem 0' }}>📸 Scanner</h2>
        
        {cameraStatus === 'idle' && (
          <div style={{ textAlign: 'center', padding: '2rem' }}>
            <input 
              type="file" 
              accept="image/*" 
              ref={fileInputRef}
              onChange={onImageUpload}
              style={{ display: 'none' }}
            />
            <button 
              onClick={() => fileInputRef.current?.click()}
              style={{ background: '#10b981', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' }}
            >
              📸 Snap Flyer
            </button>
            <p style={{ marginTop: '1rem', color: '#9ca3af' }}>Snap a photo of a printed event flyer</p>
          </div>
        )}
        
        {cameraStatus === 'analyzing' && (
          <div style={{ textAlign: 'center', padding: '2rem' }}>
            <p>Analyzing flyer... ⏳</p>
          </div>
        )}
        
        {cameraStatus === 'complete' && cameraImage && (
          <div>
            <img 
              src={cameraImage} 
              alt="Scanned flyer" 
              style={{ maxWidth: '100%', borderRadius: '8px', marginBottom: '1rem' }} 
            />
            <p style={{ color: '#10b981' }}>✅ Scan complete</p>
            <p style={{ color: '#f59e0b' }}>
              Theme extracted • {onParsePlusCode('8FVC9G8F+V8')?.plusCode || 'Plus code detected'} • Colors packed
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function FlyerView({ 
  eventData,
  themeData,
  timezoneData,
  onUpdateTimezone,
  onDownloadICS,
  onPackTheme
}: {
  eventData: EventData | null;
  themeData: ThemeData | null;
  timezoneData: timezone.TimezoneBannerData | null;
  onUpdateTimezone: () => void;
  onDownloadICS: () => void;
  onPackTheme: () => string;
}) {
  if (!eventData) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem' }}>
        <p style={{ color: '#9ca3af' }}>Scan a flyer to extract theme and details</p>
      </div>
    );
  }
  
  return (
    <div>
      {/* Theme Preview */}
      {themeData && (
        <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
          <h3 style={{ margin: '0 0 1rem 0' }}>🎨 Flyer Theme</h3>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '1rem' }}>
            {themeData.colors.map((color, i) => (
              <div key={i} style={{ width: '40px', height: '40px', background: color, borderRadius: '4px' }} />
            ))}
          </div>
          <p style={{ color: '#9ca3af' }}>Background: {themeData.background} • Foreground: {themeData.foreground}</p>
          <p style={{ color: '#10b981' }}>URL Fragment: <code>{onPackTheme()}</code></p>
        </div>
      )}
      
      {/* Event Details */}
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>📅 Event Details</h3>
        <h2 style={{ marginBottom: '0.5rem' }}>{eventData.title}</h2>
        <p>{eventData.description}</p>
        <p><strong>📍 Location:</strong> {eventData.location}</p>
        {eventData.venuePlusCode && (
          <p><strong>📍 Plus Code:</strong> {eventData.venuePlusCode}</p>
        )}
        <p><strong>📍 Landmark:</strong> {eventData.landmark}</p>
        {eventData.price && <p><strong>💰 Price:</strong> {eventData.currency || 'NGN'}{eventData.price.toLocaleString()}</p>}
      </div>
      
      {/* Timezone Banner */}
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>🌍 Timezone</h3>
        <button 
          onClick={onUpdateTimezone}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', marginBottom: '1rem' }}
        >
          🔄 Update Timezone
        </button>
        
        {timezoneData && (
          <div>
            <p><strong>Event Zone:</strong> {timezoneData.eventZone}</p>
            <p><strong>Local Zone:</strong> {timezoneData.localZone}</p>
            <p><strong>Event Time (Local):</strong> {timezoneData.conversion}</p>
          </div>
        )}
      </div>
      
      {/* ICS Download */}
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>📅 Add to Calendar</h3>
        <button 
          onClick={onDownloadICS}
          style={{ background: '#3b82f6', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer' }}
        >
          ⬇️ Download .ics (RFC 5545)
        </button>
        <p style={{ marginTop: '0.5rem', color: '#9ca3af' }}>
          75-octet UTF-8 folded, ₦-safe
        </p>
      </div>
    </div>
  );
}

function GateView({ 
  gateState,
  onSimulateScan,
  onClearPasses
}: {
  gateState: GateModeState;
  onSimulateScan: () => void;
  onClearPasses: () => void;
}) {
  return (
    <div>
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 1rem 0' }}>🚪 Gate Mode</h2>
        
        <p>Current Status: {gateState.active ? '✅ Active' : '⚠️ Inactive'}</p>
        <p>Muted: {gateState.muted ? '🔇 Yes' : '🔊 No'}</p>
        <p>Valid Passes: {gateState.validCount}</p>
        <p>Denied Passes: {gateState.deniedCount}</p>
        
        <button 
          onClick={onSimulateScan}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer', marginTop: '1rem' }}
        >
          📱 Simulate Gate Scan
        </button>
        
        <p style={{ marginTop: '1rem', color: '#f59e0b' }}>
          ⚠️ Detects WhatsApp/Instagram WebViews • Prompts to load in main browser
        </p>
      </div>
      
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>📜 Stored Passes</h3>
        <ul style={{ maxHeight: '200px', overflowY: 'auto', marginBottom: '1rem' }}>
          {storedPasses.length === 0 ? (
            <li style={{ color: '#9ca3af' }}>No passes scanned yet</li>
          ) : (
            storedPasses.map((pass, i) => (
              <li key={i}>{pass}</li>
            ))
          )}
        </ul>
        <button 
          onClick={onClearPasses}
          style={{ background: '#dc3545', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer' }}
        >
          🗑️ Clear Passes
        </button>
      </div>
    </div>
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
    <div>
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 1rem 0' }}>✉️ WhatsApp RSVP</h2>
        
        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'block', marginBottom: '0.5rem' }}>Guest Name</label>
          <input 
            type="text"
            value={rsvpName}
            onChange={(e) => setRsvpName(e.target.value)}
            placeholder="John Doe"
            style={{ width: '100%', padding: '8px', borderRadius: '4px', border: 'none' }}
          />
        </div>
        
        <div style={{ marginBottom: '1rem' }}>
          <label style={{ display: 'block', marginBottom: '0.5rem' }}>Number of Guests</label>
          <input 
            type="number"
            value={rsvpCount}
            onChange={(e) => setRsvpCount(parseInt(e.target.value) || 1)}
            min={1}
            max={10}
            style={{ width: '100%', padding: '8px', borderRadius: '4px', border: 'none' }}
          />
        </div>
        
        <button 
          onClick={onGenerateRSVP}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer' }}
        >
          📤 Generate RSVP & Check-In Tag
        </button>
        
        <p style={{ marginTop: '1rem', color: '#9ca3af' }}>
          Uses core integrity module for verifiable check-in
        </p>
      </div>
      
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>📋 Demo RSVPs</h3>
        <ul style={{ marginBottom: '1rem' }}>
          <li>John Doe - 2 guests</li>
          <li>Jane Smith - 1 guest</li>
          <li>Bob Johnson - 3 guests (Vegetarian)</li>
        </ul>
      </div>
    </div>
  );
}

// ============================================================================
// Global Variable for Gate Passes
// ============================================================================

// This is needed because we can't easily pass storedPasses to GateView
let storedPasses: string[] = [];

// Expose to window for GateView
(window as any).storedPasses = storedPasses;

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
