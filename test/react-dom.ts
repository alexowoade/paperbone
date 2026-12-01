/**
 * Minimal helpers for rendering a React app into jsdom and driving it the way a user would:
 * click buttons by their text, type into inputs, pick a file. Used by the apps' Tap-to-Fix tests.
 */

import { act, createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// Tells React these renders happen inside act(), so state updates flush before assertions.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface Rendered {
  container: HTMLElement;
  unmount: () => void;
}

export async function render(Component: ComponentType): Promise<Rendered> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root!: Root;
  await act(async () => {
    root = createRoot(container);
    root.render(createElement(Component));
  });
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

/** The visible text of an element, with whitespace collapsed. */
export function text(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Buttons whose text or aria-label contains `label`. */
export function buttons(container: HTMLElement, label: string | RegExp): HTMLButtonElement[] {
  const matches = (s: string) => (typeof label === 'string' ? s.includes(label) : label.test(s));
  return Array.from(container.querySelectorAll('button')).filter(
    b => matches(text(b)) || matches(b.getAttribute('aria-label') ?? ''),
  );
}

/** The one button matching `label`; throws when there are none or several. */
export function button(container: HTMLElement, label: string | RegExp): HTMLButtonElement {
  const found = buttons(container, label);
  if (found.length !== 1) throw new Error(`Expected one button matching ${label}, found ${found.length}`);
  return found[0];
}

export async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

/** Sets an input's value through the native setter, so React's onChange sees it. */
export async function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/** The input labelled `label` (by <label for>). */
export function field(container: HTMLElement, label: string | RegExp): HTMLInputElement {
  const labels = Array.from(container.querySelectorAll('label')).filter(l =>
    typeof label === 'string' ? text(l).includes(label) : label.test(text(l)),
  );
  if (labels.length !== 1) throw new Error(`Expected one label matching ${label}, found ${labels.length}`);
  const input = container.ownerDocument.getElementById(labels[0].htmlFor) as HTMLInputElement | null;
  if (!input) throw new Error(`No input for label ${label}`);
  return input;
}

/** Picks a file in a file input and fires change, as the photo picker would. */
export async function pickFile(input: HTMLInputElement, file: File): Promise<void> {
  await act(async () => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/** Retries `check` inside act() until it stops throwing, for async work such as a scan. */
export async function waitFor(check: () => void, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - start > timeoutMs) throw error;
      await act(async () => {
        await new Promise(r => setTimeout(r, 10));
      });
    }
  }
}
