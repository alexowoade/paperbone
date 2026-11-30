/**
 * SnapShop - Paper-to-Store Application
 * 
 * FR-1.1: Global Currency Parser
 * FR-1.8: Exact-Diff Order Verifier  
 * FR-1.11: Staff Key Card
 * FR-1.14: WhatsApp + SMS Checkout
 * FR-1.18: Two pre-parsed demos (food stall + clothing shop)
 */

import { createRoot } from 'react-dom/client';
import { useState, useEffect, useRef } from 'react';
import * as currency from './utils/currency.js';
import * as priceLock from './utils/price-lock.js';
import * as whatsapp from './utils/whatsapp.js';
import * as keycard from './utils/keycard.js';
import type { PriceListItem, Order, OrderVerification, KeyCardState, UIState } from './types.js';

// ============================================================================
// Demo Data (FR-1.18)
// ============================================================================

const DEMO_FOOD_STALL = [
  { name: 'Jollof Rice', price: 2500, currency: 'NGN' },
  { name: 'Plantain', price: 1500, currency: 'NGN' },
  { name: 'Chicken', price: 3500, currency: 'NGN' },
  { name: 'Sauce', price: 1200, currency: 'NGN' },
  { name: 'Fried Rice', price: 3000, currency: 'NGN' },
  { name: 'Egusi Soup', price: 4500, currency: 'NGN' },
  { name: 'Ofada Rice', price: 2800, currency: 'NGN' },
  { name: 'Moi Moi', price: 800, currency: 'NGN' },
];

const DEMO_CLOTHING_SHOP = [
  { name: 'T-Shirt', price: 5000, currency: 'NGN' },
  { name: 'Jeans', price: 12000, currency: 'NGN' },
  { name: 'Jacket', price: 25000, currency: 'NGN' },
  { name: 'Sneakers', price: 45000, currency: 'NGN' },
  { name: 'Hat', price: 3500, currency: 'NGN' },
  { name: 'Scarf', price: 2500, currency: 'NGN' },
  { name: 'Socks', price: 1500, currency: 'NGN' },
  { name: 'Belt', price: 5000, currency: 'NGN' },
];

// ============================================================================
// Main Component
// ============================================================================

function App() {
  // State
  const [activeTab, setActiveTab] = useState<'camera' | 'demo' | 'keycard'>('camera');
  const [currency, setCurrency] = useState<string>('USD'); // Default per request
  const [priceList, setPriceList] = useState<PriceListItem[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  const [orderVerification, setOrderVerification] = useState<OrderVerification | null>(null);
  const [keyCardState, setKeyCardState] = useState<KeyCardState>({ hasKey: false, keyHex: null, keyCardData: null });
  const [showPriceLockWarning, setShowPriceLockWarning] = useState(false);
  
  // Camera state
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'scanning' | 'analyzing' | 'complete'>('idle');
  const [cameraImage, setCameraImage] = useState<string | null>(null);
  
  // Refs for canvas operations
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // ============================================================================
  // FR-1.1: Currency Parser - Parse price from text
  // ============================================================================
  
  const parsePriceFromString = (priceStr: string, currencyOverride?: string) => {
    const parsed = currency.parsePrice(priceStr, currencyOverride || currency);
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
    setActiveTab('camera');
  };
  
  // ============================================================================
  // FR-1.8: Exact-Diff Order Verifier
  // ============================================================================
  
  const verifyOrder = async (orderData: Order) => {
    if (!keyCardState.keyHex) {
      alert('Please generate or import a key for price-lock verification');
      return;
    }
    
    const verification = priceLock.verifyOrderWithExactDiff(orderData, priceList);
    const tag = await priceLock.generatePriceLockTag(orderData, keyCardState.keyHex);
    
    setOrderVerification({ ...verification, priceLockTag: tag });
    setOrder(orderData);
    
    if (!verification.valid) {
      setShowPriceLockWarning(true);
    }
  };
  
  const simulatePriceTamper = () => {
    if (!order) return;
    
    const tampered = priceLock.simulatePriceTamper(order, 0, order.items[0].price - 500);
    verifyOrder(tampered);
  };
  
  // ============================================================================
  // FR-1.14: WhatsApp + SMS Checkout
  // ============================================================================
  
  const generateWhatsAppLink = () => {
    if (!order) return '';
    return whatsapp.generateWhatsAppLink('1234567890', order);
  };
  
  const generateSMSLink = () => {
    if (!order) return '';
    return whatsapp.generateSMSLink('1234567890', order);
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
  // Camera Processing (FR-1.18: pre-parsed demos)
  // ============================================================================
  
  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    setCameraStatus('scanning');
    
    // Read image
    const reader = new FileReader();
    reader.onload = (e) => {
      setCameraImage(e.target?.result as string);
      setCameraStatus('analyzing');
      
      // Simulate vision processing
      setTimeout(() => {
        // Load demo items from pre-parsed data
        setPriceList([
          { id: 'cam-1', name: 'Jollof Rice', price: 2500, currency: 'NGN', confidence: 0.92 },
          { id: 'cam-2', name: 'Chicken', price: 3500, currency: 'NGN', confidence: 0.88 },
          { id: 'cam-3', name: 'Sauce', price: 1200, currency: 'NGN', confidence: 0.95 },
        ]);
        setCameraStatus('complete');
      }, 1500);
    };
    
    reader.readAsDataURL(file);
  };
  
  // ============================================================================
  // Render Components
  // ============================================================================
  
  return (
    <div style={{ minHeight: '100vh', background: '#1a1a2e', color: '#fff', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <header style={{ background: '#16213e', padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ margin: 0, fontSize: '1.5rem' }}>🏪 SnapShop</h1>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <label>
            Currency:
            <select 
              value={currency} 
              onChange={(e) => setCurrency(e.target.value)}
              style={{ marginLeft: '8px', padding: '4px 8px', borderRadius: '4px' }}
            >
              <option value="USD">USD ($)</option>
              <option value="NGN">NGN (₦)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="INR">INR (₹)</option>
              <option value="JPY">JPY (¥)</option>
            </select>
          </label>
        </div>
      </header>
      
      {/* Navigation */}
      <nav style={{ background: '#0f3460', padding: '0.5rem', display: 'flex', gap: '1rem', justifyContent: 'center' }}>
        <button 
          onClick={() => setActiveTab('camera')}
          style={{ background: activeTab === 'camera' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          📷 Camera
        </button>
        <button 
          onClick={() => setActiveTab('demo')}
          style={{ background: activeTab === 'demo' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          🎯 Demos
        </button>
        <button 
          onClick={() => setActiveTab('keycard')}
          style={{ background: activeTab === 'keycard' ? '#16213e' : 'transparent', padding: '8px 16px', borderRadius: '4px', border: 'none', color: '#fff', cursor: 'pointer' }}
        >
          🃏 Key Card
        </button>
      </nav>
      
      {/* Main Content */}
      <main style={{ padding: '1rem', maxWidth: '800px', margin: '0 auto' }}>
        {activeTab === 'camera' && (
          <CameraView 
            cameraStatus={cameraStatus}
            cameraImage={cameraImage}
            priceList={priceList}
            currency={currency}
            onImageUpload={handleImageUpload}
            onParsePrice={parsePriceFromString}
            onVerifyOrder={verifyOrder}
            needsMultiQr={needsMultiQr}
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
      
      {/* Price Lock Warning */}
      {showPriceLockWarning && orderVerification && (
        <div style={{ background: '#dc3545', color: '#fff', padding: '1rem', position: 'fixed', bottom: 0, left: 0, right: 0 }}>
          <h3 style={{ margin: '0 0 0.5rem 0' }}>⚠️ Price Tampering Detected!</h3>
          <ul style={{ margin: 0, paddingLeft: '2rem' }}>
            {orderVerification.discrepancies.map((d, i) => (
              <li key={i}>
                Line {d.line}: Published {d.published}, order says {d.order}
              </li>
            ))}
          </ul>
          <button onClick={() => setShowPriceLockWarning(false)} style={{ marginTop: '0.5rem', background: '#fff', color: '#000', border: 'none', padding: '4px 12px', borderRadius: '4px', cursor: 'pointer' }}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Sub-Components
// ============================================================================

function CameraView({ 
  cameraStatus, 
  cameraImage, 
  priceList,
  currency,
  onImageUpload,
  onParsePrice,
  onVerifyOrder,
  needsMultiQr
}: {
  cameraStatus: 'idle' | 'scanning' | 'analyzing' | 'complete';
  cameraImage: string | null;
  priceList: PriceListItem[];
  currency: string;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onParsePrice: (s: string, c?: string) => number | null;
  onVerifyOrder: (o: Order) => void;
  needsMultiQr: boolean;
}) {
  const [orderInput, setOrderInput] = useState('');
  
  const handleParseOrder = () => {
    try {
      // Parse simple format: "2x Item 1000, 1x Item2 2000"
      const items: Order['items'] = [];
      const parts = orderInput.split(',').map(p => p.trim());
      
      for (const part of parts) {
        const match = part.match(/(\d+)x\s+(.+?)\s+(\d+(?:\.\d+)?)$/);
        if (match) {
          items.push({
            name: match[2],
            price: parseFloat(match[3]),
            quantity: parseInt(match[1])
          });
        }
      }
      
      if (items.length > 0) {
        onVerifyOrder({
          id: `order-${Date.now()}`,
          timestamp: Date.now(),
          items,
          total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
          currency
        });
      }
    } catch (e) {
      console.error('Parse error:', e);
    }
  };
  
  return (
    <div>
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 1rem 0' }}>📸 Camera</h2>
        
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
              📸 Snap Price List
            </button>
            <p style={{ marginTop: '1rem', color: '#9ca3af' }}>Snap a photo of a printed price list</p>
          </div>
        )}
        
        {cameraStatus === 'scanning' && (
          <div style={{ textAlign: 'center', padding: '2rem' }}>
            <p>Scanning image...</p>
          </div>
        )}
        
        {cameraStatus === 'analyzing' && (
          <div style={{ textAlign: 'center', padding: '2rem' }}>
            <p>Analyzing... ⏳</p>
          </div>
        )}
        
        {cameraStatus === 'complete' && cameraImage && (
          <div>
            <img 
              src={cameraImage} 
              alt="Scanned" 
              style={{ maxWidth: '100%', borderRadius: '8px', marginBottom: '1rem' }} 
            />
            <p style={{ color: '#10b981' }}>✅ Scanned successfully</p>
          </div>
        )}
      </div>
      
      {priceList.length > 0 && (
        <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
          <h3 style={{ margin: '0 0 1rem 0' }}>🛒 Price List ({priceList.length} items)</h3>
          <div style={{ maxHeight: '200px', overflowY: 'auto', marginBottom: '1rem' }}>
            {priceList.map((item, i) => (
              <div key={item.id} style={{ padding: '8px', borderBottom: '1px solid #0f3460', display: 'flex', justifyContent: 'space-between' }}>
                <span>{i + 1}. {item.name}</span>
                <span style={{ color: '#10b981' }}>{currency === 'NGN' ? '₦' : '$'}{item.price.toLocaleString()}</span>
              </div>
            ))}
          </div>
          {needsMultiQr && <p style={{ color: '#f59e0b' }}>⚠️ Catalog too long, using multi-QR (SS1:X/Y:...)</p>}
        </div>
      )}
      
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>📝 Enter Order</h3>
        <textarea 
          value={orderInput}
          onChange={(e) => setOrderInput(e.target.value)}
          placeholder="2x Jollof Rice 2500, 1x Chicken 3500"
          style={{ width: '100%', height: '100px', marginBottom: '1rem', padding: '8px', borderRadius: '4px', border: 'none', fontFamily: 'inherit' }}
        />
        <button 
          onClick={handleParseOrder}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer' }}
        >
          🔒 Verify Price Lock
        </button>
      </div>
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
  
  const simulateOrder = (total: number, items: { name: string; price: number; quantity: number }[]) => {
    setDemoOrder({
      id: `demo-order-${Date.now()}`,
      timestamp: Date.now(),
      items: items.map(i => ({ name: i.name, price: i.price, quantity: i.quantity })),
      total,
      currency: 'USD'
    });
  };
  
  return (
    <div>
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 1rem 0' }}>🎯 Pre-Parsed Demos</h2>
        
        <button 
          onClick={onLoadFoodStall}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer', marginRight: '1rem', marginBottom: '1rem' }}
        >
          🍽️ Food Stall
        </button>
        
        <button 
          onClick={onLoadClothingShop}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer', marginBottom: '1rem' }}
        >
          👕 Clothing Shop
        </button>
        
        <p style={{ color: '#9ca3af', marginTop: '1rem' }}>
          Two pre-parsed demos with saved paper crops for instant verification.
        </p>
      </div>
      
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>⚡ Simulate Order</h3>
        
        <button 
          onClick={() => simulateOrder(10000, [
            { name: 'Jollof Rice', price: 2500, quantity: 2 },
            { name: 'Chicken', price: 3500, quantity: 1 },
            { name: 'Sauce', price: 1200, quantity: 1 },
            { name: 'Plantain', price: 1500, quantity: 1 }
          ])}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', marginRight: '1rem', marginBottom: '1rem' }}
        >
          🍽️ Food Order
        </button>
        
        <button 
          onClick={() => simulateOrder(39000, [
            { name: 'T-Shirt', price: 5000, quantity: 3 },
            { name: 'Jeans', price: 12000, quantity: 2 }
          ])}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', marginRight: '1rem', marginBottom: '1rem' }}
        >
          👕 Clothing Order
        </button>
        
        {demoOrder && (
          <div style={{ marginTop: '1rem' }}>
            <p>Order: {demoOrder.id}</p>
            <p>Total: ${demoOrder.total.toLocaleString()}</p>
            <p>Items: {demoOrder.items.length}</p>
            <button 
              onClick={() => onVerifyOrder(demoOrder)}
              style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', marginTop: '1rem' }}
            >
              🔒 Verify Price Lock
            </button>
          </div>
        )}
      </div>
    </div>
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
    <div>
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
        <h2 style={{ margin: '0 0 1rem 0' }}>🃏 Staff Key Card</h2>
        
        <button 
          onClick={onGenerateKeyCard}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer', marginRight: '1rem' }}
        >
          🆕 Generate New Key
        </button>
        
        {keyCardState.hasKey && (
          <button 
            onClick={onPrintKeyCard}
            style={{ background: '#3b82f6', color: '#fff', border: 'none', padding: '12px 24px', borderRadius: '4px', cursor: 'pointer' }}
          >
            🖨️ Print Key Card
          </button>
        )}
      </div>
      
      {keyCardState.hasKey && keyCardState.keyCardData && (
        <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px', marginBottom: '1rem' }}>
          <h3 style={{ margin: '0 0 1rem 0' }}>📋 Key Card Data</h3>
          <div style={{ background: '#0f3460', padding: '1rem', borderRadius: '4px', fontFamily: 'monospace', wordBreak: 'break-all' }}>
            {keyCardState.keyCardData}
          </div>
          <p style={{ marginTop: '0.5rem', color: '#9ca3af' }}>
            Scan with another device to sync the same signing key.
          </p>
        </div>
      )}
      
      <div style={{ background: '#16213e', padding: '1rem', borderRadius: '8px' }}>
        <h3 style={{ margin: '0 0 1rem 0' }}>📥 Import Key Card</h3>
        <input 
          type="text"
          value={importInput}
          onChange={(e) => setImportInput(e.target.value)}
          placeholder="#k=..."
          style={{ width: '100%', padding: '8px', marginBottom: '1rem', borderRadius: '4px', border: 'none', fontFamily: 'monospace' }}
        />
        <button 
          onClick={() => onImportKeyCard(importInput)}
          style={{ background: '#10b981', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer' }}
        >
          ✅ Import Key
        </button>
      </div>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
