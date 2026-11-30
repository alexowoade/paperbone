/**
 * Paperbone Blueprint Implementation
 */

import type { PaperBlueprint } from './types.js';

// ============================================================================
// Generic Blueprint Implementation
// ============================================================================

export class Blueprint<TData, TTuple> implements PaperBlueprint<TData, TTuple> {
  constructor(
    public id: string,
    public version: string,
    public visionInstructions: string,
    private packFn: (data: TData) => TTuple,
    private unpackFn: (tuple: TTuple) => TData,
    private payloadFn: (tuple: TTuple) => string
  ) {}

  pack(data: TData): TTuple {
    return this.packFn(data);
  }

  unpack(tuple: TTuple): TData {
    return this.unpackFn(tuple);
  }

  canonicalPayload(tuple: TTuple): string {
    return this.payloadFn(tuple);
  }
}

// ============================================================================
// Blueprint Builder
// ============================================================================

export class BlueprintBuilder<TData, TTuple> {
  private _id = '';
  private _version = '1.0.0';
  private _visionInstructions = '{}';
  // Parenthesised, otherwise `() => {} as T` parses the braces as an empty
  // function body and the `as` clause becomes a syntax error.
  private _packFn: (data: TData) => TTuple = () => ({} as TTuple);
  private _unpackFn: (tuple: TTuple) => TData = () => ({} as TData);
  private _payloadFn: (tuple: TTuple) => string = () => '';

  id(id: string): this {
    this._id = id;
    return this;
  }

  version(version: string): this {
    this._version = version;
    return this;
  }

  visionInstructions(instructions: string): this {
    this._visionInstructions = instructions;
    return this;
  }

  pack(fn: (data: TData) => TTuple): this {
    this._packFn = fn;
    return this;
  }

  unpack(fn: (tuple: TTuple) => TData): this {
    this._unpackFn = fn;
    return this;
  }

  payload(fn: (tuple: TTuple) => string): this {
    this._payloadFn = fn;
    return this;
  }

  build(): PaperBlueprint<TData, TTuple> {
    return new Blueprint<TData, TTuple>(
      this._id,
      this._version,
      this._visionInstructions,
      this._packFn,
      this._unpackFn,
      this._payloadFn
    );
  }
}

// ============================================================================
// Example Blueprint for Price List (SnapShop)
// ============================================================================

export interface PriceListItem {
  name: string;
  price: number;
  currency: string;
}

export interface PriceListTuple {
  items: Array<{
    name: string;
    price: string;
    currency: string;
  }>;
  version: string;
  timestamp: number;
}

export const createPriceListBlueprint = () => {
  return new BlueprintBuilder<PriceListItem[], PriceListTuple>()
    .id('price-list-v1')
    .version('1.0.0')
    .visionInstructions(JSON.stringify({
      type: 'price-list',
      expectedFields: ['name', 'price'],
      format: 'text-dense'
    }))
    .pack((items) => ({
      items: items.map(item => ({
        name: item.name,
        price: String(item.price),
        currency: item.currency
      })),
      version: '1.0.0',
      timestamp: Date.now()
    }))
    .unpack((tuple) => 
      tuple.items.map(item => ({
        name: item.name,
        price: parseFloat(item.price),
        currency: item.currency
      }))
    )
    .payload((tuple) => JSON.stringify(tuple))
    .build();
};

// ============================================================================
// Example Blueprint for Event Flyer (SnapFlyer)
// ============================================================================

export interface EventFlyerData {
  title: string;
  date: string;  // ISO format
  timezone: string;
  location: string;
  venueCoords?: { lat: number; lng: number };
  venuePlusCode?: string;
  description: string;
  colors: string[];
}

export interface EventFlyerTuple {
  title: string;
  timestamp: string;
  timezone: string;
  location: string;
  coordinates?: { lat: number; lng: number };
  plusCode?: string;
  description: string;
  palette: string[];
  version: string;
}

export const createEventFlyerBlueprint = () => {
  return new BlueprintBuilder<EventFlyerData, EventFlyerTuple>()
    .id('event-flyer-v1')
    .version('1.0.0')
    .visionInstructions(JSON.stringify({
      type: 'event-flyer',
      expectedFields: ['title', 'date', 'location'],
      format: 'text-layout'
    }))
    .pack((data) => ({
      title: data.title,
      timestamp: data.date,
      timezone: data.timezone,
      location: data.location,
      coordinates: data.venueCoords,
      plusCode: data.venuePlusCode,
      description: data.description,
      palette: data.colors,
      version: '1.0.0'
    }))
    .unpack((tuple) => ({
      title: tuple.title,
      date: tuple.timestamp,
      timezone: tuple.timezone,
      location: tuple.location,
      venueCoords: tuple.coordinates,
      venuePlusCode: tuple.plusCode,
      description: tuple.description,
      colors: tuple.palette
    }))
    .payload((tuple) => JSON.stringify(tuple))
    .build();
};
