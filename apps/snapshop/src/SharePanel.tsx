/**
 * Share the saved price list: a QR code of the storefront link, the link with a Copy button, and
 * a WhatsApp share button. All three carry the same link, including the price-lock tag.
 */

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import * as storefront from './utils/storefront.js';
import { formatToE164 } from './utils/whatsapp.js';
import { MAX_PHONE } from './utils/studio-storage.js';
import type { PriceListItem } from './types.js';

/** Quiet zone around the QR, in modules, as the QR spec requires. */
const QUIET_ZONE = 4;

/**
 * QR code as an inline SVG: one path, one unit per module, error correction level M as the protocol
 * rules require. The SVG scales without blurring, and needs no canvas or image URL.
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (qr.modules.get(y, x)) d += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`;
    }
  }
  const full = size + QUIET_ZONE * 2;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="share-qr__code"
      viewBox={`0 0 ${full} ${full}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-qr-version={qr.version}
      data-qr-modules={size}
    >
      <rect width={full} height={full} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}

type CopyState = 'idle' | 'copied' | 'manual';

export interface SharePanelProps {
  items: PriceListItem[];
  currency: string;
  keyHex: string | null;
  shopName: string;
  setShopName: (name: string) => void;
  /** The shop phone as typed. The link carries it in E.164 when it reads as a full number. */
  shopPhone: string;
  setShopPhone: (phone: string) => void;
  onOpenKeyCard: () => void;
}

export function SharePanel({ items, currency, keyHex, shopName, setShopName, shopPhone, setShopPhone, onOpenKeyCard }: SharePanelProps) {
  const [link, setLink] = useState<{ url: string; tag: string } | null>(null);
  const [copy, setCopy] = useState<CopyState>('idle');
  const linkRef = useRef<HTMLInputElement>(null);

  // The phone the link carries: E.164 when the typed number reads as a full one, else none.
  const typedPhone = shopPhone.trim();
  const e164 = typedPhone ? formatToE164(typedPhone) : '';
  const linkPhone = storefront.isShopPhone(e164) ? e164 : null;

  // Rebuild the link (and its tag) whenever the list, currency, name, phone or key changes.
  useEffect(() => {
    setCopy('idle');
    if (!keyHex || items.length === 0) {
      setLink(null);
      return;
    }
    let current = true;
    storefront.buildStorefront(items, currency, shopName, keyHex, linkPhone).then(
      built => { if (current) setLink(built); },
      err => { console.error('Could not build the storefront link:', err); if (current) setLink(null); },
    );
    return () => { current = false; };
  }, [items, currency, shopName, linkPhone, keyHex]);

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopy('copied');
    } catch {
      // No clipboard access (older browser or permission denied): select the link for a manual copy.
      linkRef.current?.focus();
      linkRef.current?.select();
      setCopy('manual');
    }
  };

  const fitsOneQr = link !== null && link.url.length <= storefront.SINGLE_QR_LIMIT;

  return (
    <section className="card" aria-labelledby="share-heading">
      <div className="card__head">
        <div>
          <p className="eyebrow">
            <span className="dot" aria-hidden="true" />
            Step 3 · Share
          </p>
          <h2 className="card__title" id="share-heading">Share your store</h2>
          <p className="card__sub">
            Buyers scan the QR or open the link to see this price list. The prices travel inside
            the link with a price-lock tag, so there is no account and no server.
          </p>
        </div>
      </div>

      <div className="stack stack--sm">
        <div>
          <label className="label" htmlFor="shop-name">Shop name</label>
          <input
            id="shop-name"
            className="input"
            value={shopName}
            onChange={e => setShopName(e.target.value)}
            maxLength={storefront.MAX_SHOP_NAME_CHARS}
            placeholder="Mama Put Kitchen"
            autoComplete="organization"
          />
          <p className="hint">Shown at the top of your store. Changing it makes a new link.</p>
        </div>

        <div>
          <label className="label" htmlFor="shop-phone">Shop phone (WhatsApp)</label>
          <input
            id="shop-phone"
            type="tel"
            className="input input--mono"
            value={shopPhone}
            onChange={e => setShopPhone(e.target.value)}
            maxLength={MAX_PHONE}
            placeholder="+234 801 234 5678"
            inputMode="tel"
            autoComplete="tel"
            aria-describedby="shop-phone-hint"
          />
          <p className={typedPhone && !linkPhone ? 'fix-error' : 'hint'} id="shop-phone-hint">
            {!typedPhone
              ? "Buyers' orders open WhatsApp and they pick your chat. Add your number so orders come straight to you."
              : linkPhone
                ? <>Buyers' orders open WhatsApp to <code>{linkPhone}</code>. Changing it makes a new link.</>
                : 'This is not a full phone number yet, so the link leaves it out. Type a leading + and the country code for numbers outside US/Canada.'}
          </p>
        </div>

        {!keyHex ? (
          <div className="notice notice--amber">
            <span className="notice__icon" aria-hidden="true">🔑</span>
            <span>
              Sharing needs your signing key, so the link can carry a price-lock tag.{' '}
              <button type="button" className="btn btn--sm btn--ghost share-inline-btn" onClick={onOpenKeyCard}>
                Open Key Card
              </button>
            </span>
          </div>
        ) : !link ? (
          <p className="hint" role="status">Preparing the link…</p>
        ) : (
          <>
            {fitsOneQr ? (
              <figure className="share-qr">
                <QrCode text={link.url} label={`QR code for the storefront link of ${shopName.trim() || 'this shop'}`} />
                <figcaption className="hint">Scan with a phone camera to open the store.</figcaption>
              </figure>
            ) : (
              <div className="notice notice--amber">
                <span className="notice__icon" aria-hidden="true">⚠️</span>
                <span>
                  This price list is too long for one QR code ({link.url.length} of {storefront.SINGLE_QR_LIMIT}{' '}
                  characters). Share the link or send it on WhatsApp instead.
                </span>
              </div>
            )}

            <div>
              <label className="label" htmlFor="share-link">Store link</label>
              <div className="share-link">
                <input
                  id="share-link"
                  ref={linkRef}
                  className="input input--mono"
                  value={link.url}
                  readOnly
                  onFocus={e => e.currentTarget.select()}
                />
                <button type="button" className="btn btn--primary btn--sm" onClick={copyLink}>
                  Copy
                </button>
              </div>
              <p className="hint" role="status" aria-live="polite">
                {copy === 'copied' && 'Link copied.'}
                {copy === 'manual' && 'Copying is blocked here. The link is selected; copy it from your keyboard menu.'}
              </p>
            </div>

            <a
              className="btn btn--primary btn--block"
              href={storefront.whatsAppShareLink(link.url, shopName)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span aria-hidden="true">💬</span>
              Share on WhatsApp
            </a>

            <p className="hint">
              Price-lock tag <code>{link.tag}</code>. It is made with your signing key from the
              names, prices, currency, shop name and phone, and changes when any of them change.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
