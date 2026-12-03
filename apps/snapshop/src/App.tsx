/**
 * SnapShop - Paper-to-Store Application
 * 
 * FR-1.1: Global Currency Parser
 * FR-1.8: Exact-Diff Order Verifier  
 * FR-1.11: Staff Key Card
 * FR-1.14: WhatsApp + SMS Checkout
 * FR-1.17: "Stitched Market Ink" UI (emerald solid stitch = high confidence,
 *          amber dashed stitch = tap-to-fix)
 * FR-1.18: Two pre-parsed demos (food stall + clothing shop)
 */

import { useState, useRef, useEffect } from 'react';
import * as currencyUtils from './utils/currency.js';
import * as cart from './utils/cart.js';
import * as priceLock from './utils/price-lock.js';
import * as whatsapp from './utils/whatsapp.js';
import * as keycard from './utils/keycard.js';
import * as vision from './utils/vision.js';
import * as fix from './utils/tap-to-fix.js';
import * as studioStorage from './utils/studio-storage.js';
import { TapToFix } from './TapToFix.js';
import { SharePanel } from './SharePanel.js';
import type { DraftLine } from './utils/tap-to-fix.js';
import type { PriceListItem, Order, OrderVerification, KeyCardState } from './types.js';
import './styles.css';

/** A real menu photo bundled with the app, so a judge can try the live scan with one tap. */
export const SAMPLE_URL = '/sample-menu.jpg';

// ============================================================================
// Demo Data (FR-1.18)
// ============================================================================

// Prices are in US dollars, matching the app's default store currency.
const DEMO_FOOD_STALL = [
  { name: 'Jollof Rice', price: 12.5, currency: 'USD' },
  { name: 'Plantain', price: 4.5, currency: 'USD' },
  { name: 'Chicken', price: 9, currency: 'USD' },
  { name: 'Sauce', price: 1.5, currency: 'USD' },
  { name: 'Fried Rice', price: 11, currency: 'USD' },
  { name: 'Egusi Soup', price: 14, currency: 'USD' },
  { name: 'Ofada Rice', price: 13, currency: 'USD' },
  { name: 'Moi Moi', price: 3.5, currency: 'USD' },
];

const DEMO_CLOTHING_SHOP = [
  { name: 'T-Shirt', price: 18, currency: 'USD' },
  { name: 'Jeans', price: 45, currency: 'USD' },
  { name: 'Jacket', price: 89, currency: 'USD' },
  { name: 'Sneakers', price: 120, currency: 'USD' },
  { name: 'Hat', price: 15, currency: 'USD' },
  { name: 'Scarf', price: 12, currency: 'USD' },
  { name: 'Socks', price: 6, currency: 'USD' },
  { name: 'Belt', price: 22, currency: 'USD' },
];

/** Buyer simulator baskets. Totals are derived from the lines, never typed. */
const DEMO_FOOD_ORDER = [
  { name: 'Jollof Rice', price: 12.5, quantity: 2 },
  { name: 'Chicken', price: 9, quantity: 1 },
  { name: 'Sauce', price: 1.5, quantity: 1 },
  { name: 'Plantain', price: 4.5, quantity: 1 }
];

const DEMO_CLOTHING_ORDER = [
  { name: 'T-Shirt', price: 18, quantity: 3 },
  { name: 'Jeans', price: 45, quantity: 2 }
];

/** Demo shop number, from the 555-01xx range reserved for fiction. */
const DEMO_SHOP_PHONE = '(202) 555-0123';

/** Share of the first line's price the tamper simulator takes off. */
const TAMPER_DISCOUNT = 0.2;

// ============================================================================
// Display Helpers (presentation only)
// ============================================================================

/** Confidence at or above this reads as emerald/solid; below it, amber/dashed. */
const CONFIDENCE_THRESHOLD = 0.9;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$', NGN: '₦', EUR: '€', GBP: '£', INR: '₹', JPY: '¥'
};

const CURRENCY_OPTIONS = [
  { code: 'USD', label: 'USD ($)' },
  { code: 'NGN', label: 'NGN (₦)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'INR', label: 'INR (₹)' },
  { code: 'JPY', label: 'JPY (¥)' },
];

function symbolFor(code: string): string {
  return CURRENCY_SYMBOLS[code.toUpperCase()] ?? `${code} `;
}

/**
 * Display a price. Whole amounts drop the decimals ($9, ₦2,500); fractional
 * amounts show the currency's full minor units ($12.50, not $12.5).
 */
function money(amount: number, code: string): string {
  const units = currencyUtils.getMinorUnits(code);
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : units,
    maximumFractionDigits: units
  });
  return `${symbolFor(code)}${formatted}`;
}

/**
 * The price a tampering buyer would claim: TAMPER_DISCOUNT off, rounded to
 * the currency's minor unit. $12.50 becomes $10 and ₦2,500 becomes ₦2,000.
 * Always differs from the original, so the diff check has something to catch.
 */
function tamperedPrice(price: number, code: string): number {
  const factor = 10 ** currencyUtils.getMinorUnits(code);
  const discounted = Math.round(price * (1 - TAMPER_DISCOUNT) * factor) / factor;
  return discounted !== price ? discounted : price + 1 / factor;
}

function sumLines(items: { price: number; quantity: number }[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

const TABS = [
  { id: 'camera' as const, icon: '📷', label: 'Camera' },
  { id: 'demo' as const, icon: '🎯', label: 'Demos' },
  { id: 'keycard' as const, icon: '🃏', label: 'Key Card' },
];

/** Shown when Tap-to-Fix reopens from a scan kept before a reload. */
export const RESTORED_NOTE = 'Your scan was restored from before the page reloaded. The photo is not kept, only the items read from it.';

// ============================================================================
// Main Component
// ============================================================================

function App() {
  // Saved work on this device: a reload restores the price list, currency, shop name and key.
  const [saved] = useState(() => studioStorage.loadStudio());
  // A scan kept from before a reload reopens Tap-to-Fix, even when a saved price list exists.
  // The photo is not kept. Saving it replaces the saved list; discarding it keeps the saved list.
  const [draft] = useState(() => studioStorage.loadDraft());
  
  // State
  const [activeTab, setActiveTab] = useState<'camera' | 'demo' | 'keycard'>('camera');
  const [currency, setCurrency] = useState<string>(draft?.currency ?? saved?.currency ?? 'USD'); // Default per request
  const [priceList, setPriceList] = useState<PriceListItem[]>(saved?.priceList ?? []);
  const [order, setOrder] = useState<Order | null>(null);
  const [orderVerification, setOrderVerification] = useState<OrderVerification | null>(null);
  const [keyCardState, setKeyCardState] = useState<KeyCardState>(() => saved?.keyHex
    ? { hasKey: true, keyHex: saved.keyHex, keyCardData: keycard.generateKeyCardString(saved.keyHex) }
    : { hasKey: false, keyHex: null, keyCardData: null });
  const [showPriceLockWarning, setShowPriceLockWarning] = useState(false);
  
  // FR-1.14: the shop's own number. Checkout links are addressed to it, and the storefront link carries
  // it so buyers' orders reach the shop. Saved on this device; empty until the merchant types one, so
  // a storefront never carries the demo number.
  const [shopPhone, setShopPhone] = useState(saved?.shopPhone ?? '');
  
  // Storefront sharing: the name shown at the top of the buyer's store
  const [shopName, setShopName] = useState(saved?.shopName ?? '');
  
  // Keep the saved work on this device whenever it changes.
  useEffect(() => {
    studioStorage.saveStudio({ priceList, currency, shopName, shopPhone, keyHex: keyCardState.keyHex });
  }, [priceList, currency, shopName, shopPhone, keyCardState.keyHex]);
  
  // Camera state
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'scanning' | 'analyzing' | 'complete'>(draft ? 'complete' : 'idle');
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(draft ? RESTORED_NOTE : null);
  
  // Tap-to-Fix: the lines being checked before they replace the price list. `key` remounts the
  // editor for each new scan or edit, so it starts from these lines.
  const [fixing, setFixing] = useState<{ key: number; lines: DraftLine[] } | null>(() => draft
    ? { key: 0, lines: fix.draftsFromScan(draft.items, draft.currency, 'restored') }
    : null);
  const openTapToFix = (lines: DraftLine[]) => setFixing({ key: Date.now(), lines });
  /** Closes Tap-to-Fix without saving: the scan is thrown away, so its draft goes too. */
  const discardFix = () => {
    studioStorage.clearDraft();
    setFixing(null);
  };
  
  // Refs for canvas operations
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // ============================================================================
  // FR-1.1: Currency Parser - Parse price from text
  // ============================================================================
  
  const parsePriceFromString = (priceStr: string, currencyOverride?: string) => {
    const parsed = currencyUtils.parsePrice(priceStr, currencyOverride || currency);
    return parsed ?? null;
  };
  
  // ============================================================================
  // FR-1.18: Demo Loaders
  // ============================================================================
  
  const loadFoodStallDemo = () => {
    const items: PriceListItem[] = DEMO_FOOD_STALL.map((item, i) => ({
      id: `demo-food-${i}`,
      name: item.name,
      price: item.price,
      currency: item.currency,
      confidence: 0.95
    }));
    setPriceList(items);
    discardFix();
    setActiveTab('camera');
  };
  
  const loadClothingShopDemo = () => {
    const items: PriceListItem[] = DEMO_CLOTHING_SHOP.map((item, i) => ({
      id: `demo-clothing-${i}`,
      name: item.name,
      price: item.price,
      currency: item.currency,
      confidence: 0.92
    }));
    setPriceList(items);
    discardFix();
    setActiveTab('camera');
  };
  
  // ============================================================================
  // FR-1.8: Exact-Diff Order Verifier
  // ============================================================================
  
  /** Checks an order against the catalogue: the published price list unless one is passed in. */
  const verifyOrder = async (orderData: Order, catalog: PriceListItem[] = priceList) => {
    if (!keyCardState.keyHex) {
      alert('Please generate or import a key for price-lock verification');
      return;
    }
    
    const verification = priceLock.verifyOrderWithExactDiff(orderData, catalog);
    
    // NFR-2.7: a tampered order is rejected before checkout, so it never
    // receives a price-lock tag that would vouch for its prices.
    const tag = verification.valid
      ? await priceLock.generatePriceLockTag(orderData, keyCardState.keyHex)
      : '';
    
    setOrderVerification({ ...verification, priceLockTag: tag });
    setOrder(orderData);
    
    if (!verification.valid) {
      setShowPriceLockWarning(true);
    }
    
    // The result and checkout live in the capture flow, so surface them
    setActiveTab('camera');
  };
  
  // FR-1.10: one-tap buyer price tamper, to demonstrate the exact-diff check.
  // Returns the tampered order so the pasted-order box shows exactly what was
  // checked (the tampered prices and total), not the original pasted text.
  const simulatePriceTamper = (): Order | undefined => {
    if (!order) return undefined;

    const first = order.items[0];
    const tampered = priceLock.simulatePriceTamper(order, 0, tamperedPrice(first.price, order.currency));
    verifyOrder(tampered);
    return tampered;
  };
  
  // ============================================================================
  // FR-1.14: WhatsApp + SMS Checkout
  // ============================================================================
  
  // wa.me wants bare digits; the sms: scheme accepts the leading +
  const checkoutPhone = whatsapp.formatToE164(shopPhone);
  const checkoutPhoneValid = whatsapp.isValidPhoneNumber(checkoutPhone);
  
  // FR-1.16: both bodies carry the same price-lock tag
  const priceLockTag = orderVerification?.priceLockTag || undefined;
  
  const generateWhatsAppLink = () => {
    if (!order) return '';
    return whatsapp.generateWhatsAppLink(checkoutPhone.replace(/^\+/, ''), order, priceLockTag);
  };
  
  const generateSMSLink = () => {
    if (!order) return '';
    return whatsapp.generateSMSLink(checkoutPhone, order, priceLockTag);
  };
  
  // ============================================================================
  // FR-1.11: Staff Key Card
  // ============================================================================
  
  const generateKeyCard = async () => {
    const keyHex = await priceLock.generateRandomKey();
    const cardData = keycard.generateKeyCardString(keyHex);
    
    setKeyCardState({
      hasKey: true,
      keyHex,
      keyCardData: cardData
    });
  };
  
  const importKeyCard = (cardString: string) => {
    const keyHex = keycard.extractKeyFromCard(cardString);
    if (keyHex) {
      setKeyCardState({
        hasKey: true,
        keyHex,
        keyCardData: cardString
      });
    } else {
      alert('Invalid key card format');
    }
  };
  
  const printKeyCard = () => {
    if (!keyCardState.keyHex) return;
    const html = keycard.generateKeyCardHTML(keyCardState.keyHex);
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.print();
    }
  };
  
  // ============================================================================
  // FR-1.5: Multi-QR Support (placeholder for long catalogs)
  // ============================================================================
  
  const needsMultiQr = priceList.length > 20;
  
  // ============================================================================
  // Camera Processing: the photo goes to the vision router worker
  // ============================================================================
  
  const scanFile = async (file: File) => {
    // A new photo: the last scan's draft goes before the worker is called.
    studioStorage.clearDraft();
    setScanError(null);
    setScanNote(null);
    setFixing(null);
    setCameraStatus('scanning');
    
    // The preview only needs a local data URL; the worker gets a re-encoded JPEG.
    const preview = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    setCameraImage(preview);
    setCameraStatus('analyzing');
    
    try {
      const reply = await vision.readPhoto(file);
      const detected = reply.currency && CURRENCY_OPTIONS.some(o => o.code === reply.currency)
        ? reply.currency
        : null;
      const storeCurrency = detected ?? currency;
      const lines = fix.draftsFromReply(reply, storeCurrency, `cam-${Date.now()}`);
      const unpriced = lines.filter(l => !l.price).length;
      // Keep the scan until it is saved or discarded, so a reload does not lose it.
      studioStorage.saveDraft({ items: reply.items, currency: storeCurrency });
      
      if (detected) setCurrency(detected);
      setScanNote([
        lines.length === 0
          ? (reply.type === 'event-flyer'
            ? 'This looks like an event flyer, not a price list. Type the items in below, or try a photo of a menu or price board.'
            : 'No names or prices could be read from this photo. Type them in below, or try a sharper, closer shot.')
          : '',
        unpriced > 0 ? `${unpriced} line${unpriced === 1 ? '' : 's'} had no readable price.` : '',
        reply.currency && !detected ? `The photo shows ${reply.currency}, which is not in the currency list, so prices are read as ${currency}.` : '',
      ].filter(Boolean).join(' ') || null);
      openTapToFix(lines);
    } catch (err) {
      // Tap-to-Fix floor: whatever went wrong, the merchant can still type the list in.
      console.error('Vision scan failed:', err);
      setScanError(err instanceof vision.VisionError ? err.message : 'Something went wrong reading this photo.');
      if (!preview?.startsWith('data:image/')) setCameraImage(null);
      openTapToFix([]);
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
      await scanFile(new File([blob], 'sample-menu.jpg', { type: blob.type || 'image/jpeg' }));
    } catch (err) {
      console.error('Could not load the sample menu:', err);
      setScanError('The sample menu could not be loaded.');
    }
  }

  /** Tap-to-Fix save: the corrected lines become the price list, and the price lock follows them. */
  const saveCorrections = async (items: PriceListItem[]) => {
    setPriceList(items);
    studioStorage.clearDraft();
    setFixing(null);
    setScanError(null);
    setScanNote(null);
    // The last check only means something against the list it was checked
    // against. A corrected list still covers the checked order, so check it,
    // and re-seal its price-lock tag, against the corrected prices. A new
    // catalog does not cover it, so the old banner and result go instead of
    // showing against a list they were never checked against.
    const names = new Set(items.map((item) => item.name.trim().toLowerCase()));
    const stillCovered = order?.items.every((item) => names.has(item.name.trim().toLowerCase()));
    if (order && keyCardState.keyHex && stillCovered) {
      await verifyOrder(order, items);
    } else {
      setOrderVerification(null);
      setShowPriceLockWarning(false);
    }
  };
  
  // ============================================================================
  // Render
  // ============================================================================
  
  return (
    <div className="app">
      {/* Header */}
      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand">
            <span className="brand__stamp" aria-hidden="true">🏪</span>
            <span className="brand__text">
              <span className="brand__name">SnapShop</span>
              <span className="brand__tag">Paper → Store</span>
            </span>
          </div>
          
          <div className="field-inline">
            <label className="field-inline__label" htmlFor="currency-select">Currency</label>
            <select
              id="currency-select"
              className="select"
              aria-label="Store currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>{opt.label}</option>
              ))}
            </select>
          </div>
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
          <CameraView 
            cameraStatus={cameraStatus}
            cameraImage={cameraImage}
            scanError={scanError}
            scanNote={scanNote}
            priceList={priceList}
            currency={currency}
            orderVerification={orderVerification}
            order={order}
            hasKey={keyCardState.hasKey}
            shopPhone={shopPhone}
            setShopPhone={setShopPhone}
            checkoutPhone={checkoutPhone}
            checkoutPhoneValid={checkoutPhoneValid}
            onImageUpload={handleImageUpload}
            onUseSample={useSample}
            onParsePrice={parsePriceFromString}
            onVerifyOrder={verifyOrder}
            onSimulateTamper={simulatePriceTamper}
            onWhatsAppLink={generateWhatsAppLink}
            onSmsLink={generateSMSLink}
            needsMultiQr={needsMultiQr}
            fixer={fixing && (
              <TapToFix
                key={fixing.key}
                initialLines={fixing.lines}
                currency={currency}
                formatMoney={(amount) => money(amount, currency)}
                onSave={saveCorrections}
                onCancel={discardFix}
              />
            )}
            onEditList={() => openTapToFix(fix.draftsFromItems(priceList, currency))}
            share={
              <SharePanel
                items={priceList}
                currency={currency}
                keyHex={keyCardState.keyHex}
                shopName={shopName}
                setShopName={setShopName}
                shopPhone={shopPhone}
                setShopPhone={setShopPhone}
                onOpenKeyCard={() => setActiveTab('keycard')}
              />
            }
          />
        )}
        
        {activeTab === 'demo' && (
          <DemoView 
            onLoadFoodStall={loadFoodStallDemo}
            onLoadClothingShop={loadClothingShopDemo}
            onVerifyOrder={verifyOrder}
          />
        )}
        
        {activeTab === 'keycard' && (
          <KeyCardView 
            keyCardState={keyCardState}
            onGenerateKeyCard={generateKeyCard}
            onImportKeyCard={importKeyCard}
            onPrintKeyCard={printKeyCard}
          />
        )}
      </main>
      
      {/* Hidden canvas retained for crop/downscale operations */}
      <canvas ref={canvasRef} className="sr-only" aria-hidden="true" />
      
      {/* Price Lock Warning (FR-1.9: exact line-level discrepancies) */}
      {showPriceLockWarning && orderVerification && (
        <div className="sheet" role="alert">
          <div className="sheet__panel">
            <div className="sheet__head">
              <div>
                <p className="eyebrow" style={{ color: 'var(--rose-bright)' }}>
                  <span className="dot" aria-hidden="true" />
                  Price lock broken
                </p>
                <h3 className="sheet__title">Price tampering detected</h3>
              </div>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => setShowPriceLockWarning(false)}
              >
                Dismiss
              </button>
            </div>
            
            <ul className="diff">
              {orderVerification.discrepancies.map((d, i) => (
                <li className="diff-row" key={i}>
                  <span className="diff-row__line">Line {d.line}</span>
                  <span className="diff-row__body">
                    <span className="diff-row__published">You published </span>
                    <span className="diff-row__order">{d.published}</span>
                    <span className="diff-row__published"> · this order says </span>
                    <span className="diff-row__order">{d.order}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Sub-Components
// ============================================================================

/** Price list row with the FR-1.17 confidence stitch marker. */
function LedgerRow({ item, index, currency }: { item: PriceListItem; index: number; currency: string }) {
  const highConfidence = item.confidence >= CONFIDENCE_THRESHOLD;
  
  return (
    <li className="ledger-row">
      <span
        className={`ledger-row__mark ledger-row__mark--${highConfidence ? 'high' : 'low'}`}
        aria-hidden="true"
      />
      <span className="ledger-row__idx tnum">{index + 1}</span>
      <span className="ledger-row__name">{item.name}</span>
      <span className="ledger-row__leader" aria-hidden="true" />
      {!highConfidence && (
        <span className="chip chip--amber">
          {Math.round(item.confidence * 100)}% · check
        </span>
      )}
      <span className="ledger-row__price tnum">{money(item.price, currency)}</span>
    </li>
  );
}

function CameraView({ 
  cameraStatus, 
  cameraImage, 
  scanError,
  scanNote,
  priceList,
  currency,
  orderVerification,
  order,
  hasKey,
  shopPhone,
  setShopPhone,
  checkoutPhone,
  checkoutPhoneValid,
  onImageUpload,
  onUseSample,
  onParsePrice,
  onVerifyOrder,
  onSimulateTamper,
  onWhatsAppLink,
  onSmsLink,
  needsMultiQr,
  fixer,
  onEditList,
  share
}: {
  cameraStatus: 'idle' | 'scanning' | 'analyzing' | 'complete';
  cameraImage: string | null;
  scanError: string | null;
  scanNote: string | null;
  priceList: PriceListItem[];
  currency: string;
  orderVerification: OrderVerification | null;
  order: Order | null;
  hasKey: boolean;
  shopPhone: string;
  setShopPhone: (s: string) => void;
  checkoutPhone: string;
  checkoutPhoneValid: boolean;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUseSample: () => void;
  onParsePrice: (s: string, c?: string) => number | null;
  onVerifyOrder: (o: Order) => void;
  onSimulateTamper: () => Order | undefined;
  onWhatsAppLink: () => string;
  onSmsLink: () => string;
  needsMultiQr: boolean;
  /** The Tap-to-Fix screen while it is open; it takes the price list's place. */
  fixer: React.ReactNode;
  onEditList: () => void;
  /** The Share section, shown once a price list is saved. */
  share: React.ReactNode;
}) {
  const [orderInput, setOrderInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const snapInputRef = useRef<HTMLInputElement>(null);
  
  const handleParseOrder = () => {
    try {
      // Parse simple format: "2x Jollof Rice $12.50, 1x Chicken 9". The price
      // token goes through the currency parser, so $12.50, 12.50 and naira
      // forms like ₦2,500 all read correctly.
      const items: Order['items'] = [];
      // Lines are separated by newlines or commas. A comma followed by exactly
      // three digits is a thousands separator ($1,250 or ₦2,500), not a break.
      const parts = orderInput.split(/\n|,(?!\d{3}(?!\d))/).map(p => p.trim()).filter(Boolean);
      
      for (const part of parts) {
        const match = part.match(/^(\d+)\s*x\s+(.+?)\s+(\S+)$/i);
        if (!match) continue;
        
        const price = onParsePrice(match[3]);
        if (price === null) continue;
        
        items.push({
          name: match[2],
          price,
          quantity: parseInt(match[1])
        });
      }
      
      if (items.length > 0) {
        onVerifyOrder({
          id: `order-${Date.now()}`,
          timestamp: Date.now(),
          items,
          total: sumLines(items),
          currency
        });
      }
    } catch (e) {
      console.error('Parse error:', e);
    }
  };
  
  const lowConfidenceCount = priceList.filter(i => i.confidence < CONFIDENCE_THRESHOLD).length;
  
  return (
    <>
      {/* Scanner */}
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Step 1 · Capture
            </p>
            <h2 className="card__title">Snap the printed price list</h2>
            <p className="card__sub">
              Point at the board or menu. The photo is sent once to the Paperbone vision service
              to read names and prices; nothing else leaves this device and there is no account.
              For a demo, use the sample menu; it is a real burger-house menu.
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
          aria-label="Take a photo of the price list"
        />
        <input 
          type="file" 
          accept="image/*" 
          ref={fileInputRef}
          onChange={onImageUpload}
          className="sr-only"
          aria-label="Upload a photo of the price list"
        />
        
        {cameraStatus === 'idle' && (
          <div className="stage">
            {scanError && (
              <div className="notice notice--rose" role="alert">
                <span className="notice__icon" aria-hidden="true">⚠️</span>
                <span>{scanError} You can also load a catalogue from the Demos tab.</span>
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
            <p className="empty__text">
              Snap opens the camera. Upload picks a photo you already have, including one saved from WhatsApp.
            </p>
            <button type="button" className="btn btn--ghost" onClick={() => void onUseSample()}>Use the SAMPLE menu</button>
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
            <p className="card__title">Finding names and prices…</p>
            <div className="progress" aria-hidden="true"><div className="progress__bar" /></div>
            <p className="empty__text">Vision router: Gemini, with a second Gemini key as fallback. This can take up to a minute.</p>
          </div>
        )}
        
        {cameraStatus === 'complete' && (
          <div className="stack stack--sm">
            {cameraImage && (
              <figure className="snapshot">
                <img src={cameraImage} alt="Scanned price list" />
              </figure>
            )}
            {scanError ? (
              <div className="notice notice--rose" role="alert">
                <span className="notice__icon" aria-hidden="true">⚠️</span>
                <span>
                  {scanError} Type the items in below{cameraImage ? ' from the photo' : ''}, or load
                  a catalogue from the Demos tab.
                </span>
              </div>
            ) : (
              <div className="notice notice--emerald">
                <span className="notice__icon" aria-hidden="true">✅</span>
                <span>
                  {fixer
                    ? 'Scan complete. Check each line below, then save.'
                    : 'Scan complete. The price list below is ready.'}
                </span>
              </div>
            )}
            {scanNote && (
              <div className="notice notice--amber">
                <span className="notice__icon" aria-hidden="true">✎</span>
                <span>{scanNote}</span>
              </div>
            )}
            <button
              type="button"
              className="btn btn--ghost btn--block"
              onClick={() => fileInputRef.current?.click()}
            >
              Scan another photo
            </button>
          </div>
        )}
      </section>
      
      {/* Tap-to-Fix replaces the catalogue while it is open */}
      {fixer}
      
      {/* Parsed catalogue */}
      {!fixer && priceList.length > 0 && (
        <section className="card stitch stitch--emerald stitch--solid">
          <div className="card__head">
            <div>
              <p className="eyebrow">
                <span className="dot" aria-hidden="true" />
                Step 2 · Catalogue
              </p>
              <h2 className="card__title">Price list</h2>
            </div>
            <span className="chip chip--emerald">{priceList.length} items</span>
          </div>
          
          <ul className={`ledger${priceList.length > 6 ? ' ledger--scroll' : ''}`}>
            {priceList.map((item, i) => (
              <LedgerRow key={item.id} item={item} index={i} currency={currency} />
            ))}
          </ul>
          
          <div className="perf" aria-hidden="true" />
          
          <div className="stack stack--sm">
            <div className="row-between">
              <span className="chip chip--emerald">
                <span className="dot" aria-hidden="true" />
                {priceList.length - lowConfidenceCount} confident
              </span>
              {lowConfidenceCount > 0 && (
                <span className="chip chip--amber">{lowConfidenceCount} to check</span>
              )}
            </div>
            
            {lowConfidenceCount > 0 && (
              <div className="notice notice--amber">
                <span className="notice__icon" aria-hidden="true">✎</span>
                <span>
                  Amber dashed lines read below {Math.round(CONFIDENCE_THRESHOLD * 100)}% confidence.
                  Tap Edit list to check them before publishing.
                </span>
              </div>
            )}
            
            <button type="button" className="btn btn--ghost btn--block" onClick={onEditList}>
              <span aria-hidden="true">✎</span>
              Edit list
            </button>
            
            {needsMultiQr && (
              <div className="notice notice--amber">
                <span className="notice__icon" aria-hidden="true">⚠️</span>
                <span>
                  Catalogue is past the single-QR budget. Printing as numbered multi-QR cards
                  (<code>SS1:X/Y:…</code>), scannable in any order.
                </span>
              </div>
            )}
          </div>
        </section>
      )}
      
      {/* Storefront sharing, once a price list is saved */}
      {!fixer && priceList.length > 0 && share}
      
      {/* Order verifier */}
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Step 4 · Verify
            </p>
            <h2 className="card__title">Check a buyer's order</h2>
            <p className="card__sub">
              Paste the WhatsApp or SMS order. Every line is diffed against your published
              catalogue, then sealed with an HMAC price-lock tag.
            </p>
          </div>
        </div>
        
        <div className="stack stack--sm">
          <div>
            <label className="label" htmlFor="order-input">Pasted order</label>
            <textarea 
              id="order-input"
              className="textarea textarea--mono"
              value={orderInput}
              onChange={(e) => setOrderInput(e.target.value)}
              placeholder="2x Jollof Rice $12.50, 1x Chicken $9"
            />
            <p className="hint">Format: <code>2x Item $12.50, 1x Item $9</code>, one line per item or comma-separated</p>
          </div>
          
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={handleParseOrder}
          >
            <span aria-hidden="true">🔒</span>
            Verify Price Lock
          </button>
          
          {!hasKey && (
            <div className="notice notice--amber">
              <span className="notice__icon" aria-hidden="true">🔑</span>
              <span>No signing key yet. Open <strong>Key Card</strong> to generate or import one.</span>
            </div>
          )}
        </div>
        
        {orderVerification && (
          <>
            <div className="perf" aria-hidden="true" />
            <VerificationResult verification={orderVerification} order={order} currency={currency} />
            
            {/* FR-1.10: one-tap buyer price tamper */}
            {order && (
              <div className="stack stack--sm" style={{ marginTop: '14px' }}>
                <button
                  type="button"
                  className="btn btn--amber btn--block"
                  onClick={() => {
                    // Show the tampered order in the pasted-order box, so the
                    // text being checked matches the banner below it.
                    const tampered = onSimulateTamper();
                    if (tampered) {
                      setOrderInput(cart.orderMessage(tampered.items, tampered.currency));
                    }
                  }}
                >
                  <span aria-hidden="true">🧪</span>
                  Simulate Buyer Price Tamper
                </button>
                <p className="hint">
                  Takes {Math.round(TAMPER_DISCOUNT * 100)}% off the first line
                  ({money(order.items[0].price, order.currency || currency)} →{' '}
                  {money(tamperedPrice(order.items[0].price, order.currency || currency), order.currency || currency)})
                  and re-runs the exact-diff check, the way a buyer editing a pasted order would.
                </p>
              </div>
            )}
          </>
        )}
      </section>
      
      {/* FR-1.14: WhatsApp + zero-data SMS checkout */}
      {order && (
        <CheckoutCard
          order={order}
          currency={currency}
          verified={orderVerification?.valid ?? false}
          priceLockTag={orderVerification?.priceLockTag ?? ''}
          shopPhone={shopPhone}
          setShopPhone={setShopPhone}
          checkoutPhone={checkoutPhone}
          checkoutPhoneValid={checkoutPhoneValid}
          onWhatsAppLink={onWhatsAppLink}
          onSmsLink={onSmsLink}
        />
      )}
    </>
  );
}

/**
 * Checkout hand-off (FR-1.14 — FR-1.16).
 *
 * Both links are built on this device: wa.me for buyers with data, and an
 * sms: link with a compact GSM-7 body for buyers without any. Each message
 * carries the order's price-lock tag. A cart that failed the price lock gets
 * no tag and cannot be sent (NFR-2.7).
 */
function CheckoutCard({
  order,
  currency,
  verified,
  priceLockTag,
  shopPhone,
  setShopPhone,
  checkoutPhone,
  checkoutPhoneValid,
  onWhatsAppLink,
  onSmsLink
}: {
  order: Order;
  currency: string;
  verified: boolean;
  priceLockTag: string;
  shopPhone: string;
  setShopPhone: (s: string) => void;
  checkoutPhone: string;
  checkoutPhoneValid: boolean;
  onWhatsAppLink: () => string;
  onSmsLink: () => string;
}) {
  const canSend = verified && checkoutPhoneValid;
  const waLink = canSend ? onWhatsAppLink() : undefined;
  const smsLink = canSend ? onSmsLink() : undefined;
  
  return (
    <section className="card">
      <div className="card__head">
        <div>
          <p className="eyebrow">
            <span className="dot" aria-hidden="true" />
            Step 5 · Checkout
          </p>
          <h2 className="card__title">Send the cart</h2>
          <p className="card__sub">
            One tap opens WhatsApp with the whole basket typed out. The SMS link carries
            the same cart for buyers with no mobile data. Both include the price-lock tag.
          </p>
        </div>
        <span className={`chip ${checkoutPhoneValid ? 'chip--emerald' : 'chip--amber'}`}>
          <span className="dot" aria-hidden="true" />
          {checkoutPhoneValid ? 'E.164 ready' : 'Check number'}
        </span>
      </div>
      
      <div className="stack stack--sm">
        <div>
          <label className="label" htmlFor="checkout-phone">Shop phone</label>
          <input
            id="checkout-phone"
            type="tel"
            className="input input--mono"
            value={shopPhone}
            onChange={(e) => setShopPhone(e.target.value)}
            placeholder={DEMO_SHOP_PHONE}
            inputMode="tel"
            autoComplete="tel"
          />
          <p className="hint">
            Sends as <code>{checkoutPhone}</code>. Numbers without a country code are read as
            US/Canada (+1); type a leading + for anywhere else, e.g. <code>+234 801 234 5678</code>.
            It is the same number as in Share your store.
          </p>
        </div>
        
        <div className="total">
          <span className="total__label">Cart total</span>
          <span className="total__value tnum">{money(order.total, order.currency || currency)}</span>
        </div>
        
        {!verified && (
          <div className="notice notice--rose">
            <span className="notice__icon" aria-hidden="true">⛔</span>
            <span>
              This cart does not match the published prices, so it has no price-lock tag and
              cannot be sent. Fix the flagged lines and verify again.
            </span>
          </div>
        )}
        
        <div className="btn-row btn-row--grow">
          <a
            className={`btn btn--primary${canSend ? '' : ' btn--disabled'}`}
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!canSend}
          >
            <span aria-hidden="true">💬</span>
            WhatsApp cart
          </a>
          
          <a
            className={`btn btn--ghost${canSend ? '' : ' btn--disabled'}`}
            href={smsLink}
            aria-disabled={!canSend}
          >
            <span aria-hidden="true">✉️</span>
            Zero-data SMS
          </a>
        </div>
        
        {priceLockTag && (
          <div>
            <p className="label">Price-lock tag in both messages</p>
            <p className="payload">{priceLockTag}</p>
            <p className="hint">
              The same tag rides at the end of the WhatsApp and SMS text, so the counter can
              check either one against the published prices.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Presents the verification state the app already computed. */
function VerificationResult({
  verification,
  order,
  currency
}: {
  verification: OrderVerification;
  order: Order | null;
  currency: string;
}) {
  const ok = verification.valid;
  
  return (
    <div className="stack stack--sm">
      <div className="row-between">
        <p className={ok ? 'eyebrow' : 'eyebrow eyebrow--amber'}>
          <span className="dot" aria-hidden="true" />
          {ok ? 'Price lock verified' : 'Price lock broken'}
        </p>
        <span className={`chip ${ok ? 'chip--emerald' : 'chip--rose'}`}>
          {ok ? 'Matches catalogue' : `${verification.discrepancies.length} mismatch`}
        </span>
      </div>
      
      {order && (
        <div className="total">
          <span className="total__label">Order total</span>
          <span className="total__value tnum">{money(order.total, order.currency || currency)}</span>
        </div>
      )}
      
      {verification.priceLockTag && (
        <div>
          <p className="label">Price-lock tag · HMAC-SHA-256</p>
          <p className="payload">{verification.priceLockTag}</p>
        </div>
      )}
      
      {!ok && verification.discrepancies.length > 0 && (
        <ul className="diff">
          {verification.discrepancies.map((d, i) => (
            <li className="diff-row" key={i}>
              <span className="diff-row__line">Line {d.line}</span>
              <span className="diff-row__body">
                <span className="diff-row__published">Published </span>
                <span className="diff-row__order">{d.published}</span>
                <span className="diff-row__published"> · order says </span>
                <span className="diff-row__order">{d.order}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DemoView({ 
  onLoadFoodStall, 
  onLoadClothingShop, 
  onVerifyOrder 
}: { 
  onLoadFoodStall: () => void;
  onLoadClothingShop: () => void;
  onVerifyOrder: (o: Order) => void;
}) {
  const [demoOrder, setDemoOrder] = useState<Order | null>(null);
  
  const simulateOrder = (items: { name: string; price: number; quantity: number }[]) => {
    setDemoOrder({
      id: `demo-order-${Date.now()}`,
      timestamp: Date.now(),
      items: items.map(i => ({ name: i.name, price: i.price, quantity: i.quantity })),
      total: sumLines(items),
      currency: 'USD'
    });
  };
  
  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Instant demo
            </p>
            <h2 className="card__title">Pre-parsed catalogues</h2>
            <p className="card__sub">
              Saved paper crops, already read. Load one to skip straight to verification.
            </p>
          </div>
        </div>
        
        <div className="demo-grid">
          <button type="button" className="demo-card" onClick={onLoadFoodStall}>
            <span className="demo-card__icon" aria-hidden="true">🍽️</span>
            <span className="demo-card__title">Food Stall</span>
            <span className="demo-card__meta">8 items · 95% confidence</span>
          </button>
          
          <button type="button" className="demo-card" onClick={onLoadClothingShop}>
            <span className="demo-card__icon" aria-hidden="true">👕</span>
            <span className="demo-card__title">Clothing Shop</span>
            <span className="demo-card__meta">8 items · 92% confidence</span>
          </button>
        </div>
      </section>
      
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow eyebrow--amber">
              <span className="dot" aria-hidden="true" />
              Buyer simulator
            </p>
            <h2 className="card__title">Simulate an order</h2>
            <p className="card__sub">
              Build an incoming order, then run it through the exact-diff verifier.
            </p>
          </div>
        </div>
        
        <div className="btn-row btn-row--grow">
          <button 
            type="button"
            className="btn btn--ghost"
            onClick={() => simulateOrder(DEMO_FOOD_ORDER)}
          >
            <span aria-hidden="true">🍽️</span>
            Food Order
          </button>
          
          <button 
            type="button"
            className="btn btn--ghost"
            onClick={() => simulateOrder(DEMO_CLOTHING_ORDER)}
          >
            <span aria-hidden="true">👕</span>
            Clothing Order
          </button>
        </div>
        
        {demoOrder ? (
          <>
            <div className="perf" aria-hidden="true" />
            <div className="stack stack--sm">
              <div className="kv">
                <div className="kv-row">
                  <span className="kv-row__k">Order</span>
                  <span className="kv-row__v">{demoOrder.id}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-row__k">Lines</span>
                  <span className="kv-row__v tnum">{demoOrder.items.length}</span>
                </div>
              </div>
              
              <ul className="ledger">
                {demoOrder.items.map((item, i) => (
                  <li className="ledger-row" key={`${item.name}-${i}`}>
                    <span className="ledger-row__idx tnum">{item.quantity}×</span>
                    <span className="ledger-row__name">{item.name}</span>
                    <span className="ledger-row__leader" aria-hidden="true" />
                    <span className="ledger-row__price tnum">
                      {money(item.price * item.quantity, demoOrder.currency)}
                    </span>
                  </li>
                ))}
              </ul>
              
              <div className="total">
                <span className="total__label">Order total</span>
                <span className="total__value tnum">{money(demoOrder.total, demoOrder.currency)}</span>
              </div>
              
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={() => onVerifyOrder(demoOrder)}
              >
                <span aria-hidden="true">🔒</span>
                Verify Price Lock
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="perf" aria-hidden="true" />
            <div className="empty">
              <span className="empty__icon" aria-hidden="true">🧾</span>
              <p className="empty__title">No simulated order yet</p>
              <p className="empty__text">Pick a basket above to stage an incoming order.</p>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function KeyCardView({ 
  keyCardState, 
  onGenerateKeyCard, 
  onImportKeyCard, 
  onPrintKeyCard 
}: { 
  keyCardState: KeyCardState;
  onGenerateKeyCard: () => void;
  onImportKeyCard: (s: string) => void;
  onPrintKeyCard: () => void;
}) {
  const [importInput, setImportInput] = useState('');
  
  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow">
              <span className="dot" aria-hidden="true" />
              Shared signing key
            </p>
            <h2 className="card__title">Staff key card</h2>
            <p className="card__sub">
              Put a second attendant's phone on the same signing key. Print the card, carry it
              to the counter, type or scan it in. Nothing leaves the device.
            </p>
          </div>
          <span className={`chip ${keyCardState.hasKey ? 'chip--emerald' : 'chip--amber'}`}>
            <span className="dot" aria-hidden="true" />
            {keyCardState.hasKey ? 'Key loaded' : 'No key'}
          </span>
        </div>
        
        <div className="btn-row btn-row--grow">
          <button type="button" className="btn btn--primary" onClick={onGenerateKeyCard}>
            <span aria-hidden="true">🆕</span>
            Generate New Key
          </button>
          
          {keyCardState.hasKey && (
            <button type="button" className="btn btn--sky" onClick={onPrintKeyCard}>
              <span aria-hidden="true">🖨️</span>
              Print Key Card
            </button>
          )}
        </div>
      </section>
      
      {keyCardState.hasKey && keyCardState.keyCardData && (
        <section className="card">
          <div className="card__head">
            <div>
              <p className="eyebrow">
                <span className="dot" aria-hidden="true" />
                Counter-safe artefact
              </p>
              <h2 className="card__title">Card preview</h2>
            </div>
          </div>
          
          <div className="stack stack--sm">
            <div className="keycard">
              <div className="keycard__head">
                <span className="keycard__stamp">Staff key card</span>
                <span className="keycard__stamp">SnapShop</span>
              </div>
              
              {keyCardState.keyHex && (
                <>
                  <p className="keycard__label">Key hex · type this on the second phone</p>
                  <p className="keycard__hex">{keyCardState.keyHex}</p>
                </>
              )}
              
              <p className="keycard__foot">
                Keep this card behind the counter. Anyone holding it can sign prices.
              </p>
            </div>
            
            <div>
              <p className="label">Scannable payload</p>
              <p className="payload">{keyCardState.keyCardData}</p>
              <p className="hint">Scan with another device to sync the same signing key.</p>
            </div>
          </div>
        </section>
      )}
      
      <section className="card">
        <div className="card__head">
          <div>
            <p className="eyebrow eyebrow--muted">
              <span className="dot" aria-hidden="true" />
              Second device
            </p>
            <h2 className="card__title">Import a key card</h2>
          </div>
        </div>
        
        <div className="stack stack--sm">
          <div>
            <label className="label" htmlFor="import-key">Key card payload</label>
            <input 
              id="import-key"
              type="text"
              className="input input--mono"
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              placeholder="#k=…"
              autoComplete="off"
              spellCheck={false}
            />
            <p className="hint">Checksum is verified before the key is accepted.</p>
          </div>
          
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={() => onImportKeyCard(importInput)}
          >
            <span aria-hidden="true">✅</span>
            Import Key
          </button>
        </div>
      </section>
    </>
  );
}

export default App;
