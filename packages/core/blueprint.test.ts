/**
 * Blueprint Tests
 */

import { describe, it, expect } from 'vitest';
import { BlueprintBuilder } from './blueprint.js';

describe('Blueprint', () => {
  it('should create a blueprint with all required fields', () => {
    const blueprint = new BlueprintBuilder<{ name: string }, { name: string }>()
      .id('test-v1')
      .version('1.0.0')
      .visionInstructions('{"type":"test"}')
      .pack(data => ({ name: data.name }))
      .unpack(tuple => ({ name: tuple.name }))
      .payload(tuple => JSON.stringify(tuple))
      .build();

    expect(blueprint.id).toBe('test-v1');
    expect(blueprint.version).toBe('1.0.0');
    expect(blueprint.visionInstructions).toBe('{"type":"test"}');
  });

  it('should pack and unpack data correctly', () => {
    const blueprint = new BlueprintBuilder<{ name: string }, { name: string }>()
      .pack(data => ({ name: data.name }))
      .unpack(tuple => ({ name: tuple.name }))
      .build();

    const data = { name: 'test' };
    const tuple = blueprint.pack(data);
    const unpacked = blueprint.unpack(tuple);

    expect(unpacked).toEqual(data);
  });

  it('should generate canonical payload', () => {
    const blueprint = new BlueprintBuilder<{ name: string }, { name: string }>()
      .pack(data => ({ name: data.name }))
      .payload(tuple => JSON.stringify(tuple))
      .build();

    const data = { name: 'test' };
    const tuple = blueprint.pack(data);
    const payload = blueprint.canonicalPayload(tuple);

    expect(payload).toBe(JSON.stringify({ name: 'test' }));
  });
});

describe('BlueprintBuilder', () => {
  it('should support method chaining', () => {
    const builder = new BlueprintBuilder();

    expect(builder.id('test')).toBe(builder);
    expect(builder.version('1.0.0')).toBe(builder);
    expect(builder.visionInstructions('{}')).toBe(builder);
    expect(builder.pack(() => ({}))).toBe(builder);
    expect(builder.unpack(() => ({}))).toBe(builder);
    expect(builder.payload(() => '')).toBe(builder);
  });
});
