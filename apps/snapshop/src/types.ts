/**
 * SnapShop Types
 */

// ============================================================================
// Price List Items
// ============================================================================

export interface PriceListItem {
  id: string;
  name: string;
  price: number;
  currency: string;
  confidence: number;
}

// ============================================================================
// Orders
// ============================================================================

export interface OrderItem {
  name: string;
  price: number;
  quantity: number;
}

export interface Order {
  id: string;
  timestamp: number;
  items: OrderItem[];
  total: number;
  currency: string;
}

export interface OrderVerification {
  valid: boolean;
  discrepancies: OrderDiscrepancy[];
  priceLockTag: string;
}

export interface OrderDiscrepancy {
  line: number;
  published: string;
  order: string;
}

// ============================================================================
// Camera States
// ============================================================================

export interface CameraState {
  status: 'idle' | 'scanning' | 'analyzing' | 'complete';
  image: string | null;
  crops: string[];
  items: PriceListItem[];
}

// ============================================================================
// Wallet & Checkout
// ============================================================================

export interface Wallet {
  phoneNumber: string;
  currency: string;
  phoneVerified: boolean;
}

export interface CheckoutState {
  items: OrderItem[];
  total: number;
  currency: string;
  waLink: string;
  smsLink: string;
}

// ============================================================================
// Key Card State
// ============================================================================

export interface KeyCardState {
  hasKey: boolean;
  keyHex: string | null;
  keyCardData: string | null;
}

// ============================================================================
// UI State
// ============================================================================

export interface UIState {
  darkMode: boolean;
  showPriceLockWarning: boolean;
  activeTab: 'camera' | 'demo' | 'keycard';
}