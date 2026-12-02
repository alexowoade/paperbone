/**
 * The buyer's storefront, served on the viewer origin (snapshop-view.pages.dev). It reads the store
 * from the URL fragment and shows it. It has no keys and calls no services.
 *
 * The buyer picks quantities and sees each line total and the order total, worked out from the prices
 * in the link. "Order on WhatsApp" opens WhatsApp with the order typed out, addressed to the shop's
 * phone when the link carries one. Nothing is sent until the buyer presses send in WhatsApp.
 */

import { useEffect, useState } from 'react';
import { formatPrice } from './utils/currency.js';
import { parseStorefront, type Storefront } from './utils/storefront.js';
import * as cart from './utils/cart.js';

function readHash() {
  return window.location.hash;
}

export function StorefrontView() {
  const [hash, setHash] = useState(readHash);

  // Opening another store link in the same tab only changes the fragment.
  useEffect(() => {
    const onChange = () => setHash(readHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const store = hash ? parseStorefront(hash) : null;

  useEffect(() => {
    document.title = store?.shopName ? `${store.shopName} · SnapShop` : 'SnapShop store';
  }, [store?.shopName]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand">
            <span className="brand__stamp" aria-hidden="true">🏪</span>
            <span className="brand__text">
              <span className="brand__name">SnapShop</span>
              <span className="brand__tag">Store</span>
            </span>
          </div>
        </div>
      </header>

      {!store ? (
        <main className="main">
          <section className="card">
            <div className="empty">
              <span className="empty__icon" aria-hidden="true">🏪</span>
              <p className="empty__title">{hash ? 'This store link is damaged' : 'No store open'}</p>
              <p className="empty__text">
                {hash
                  ? 'Part of the link may be missing. Ask the shop to share it again.'
                  : "Scan a shop's QR code or open its link to see its price list."}
              </p>
            </div>
          </section>
        </main>
      ) : (
        // A new link starts a new, empty cart.
        <Store key={hash} store={store} />
      )}
    </div>
  );
}

function Store({ store }: { store: Storefront }) {
  // quantities[i] is the quantity of store.items[i]; missing means 0.
  const [quantities, setQuantities] = useState<number[]>([]);
  const change = (index: number, by: number) =>
    setQuantities(qs => {
      const next = [...qs];
      next[index] = cart.clampQuantity((qs[index] ?? 0) + by);
      return next;
    });

  const { currency } = store;
  const lines = cart.cartLines(store.items, quantities);
  const count = cart.itemCount(lines);
  const total = cart.cartTotal(lines, currency);
  const orderUrl = count > 0 ? cart.orderWhatsAppUrl(cart.orderMessage(lines, currency), store.phone) : null;

  return (
    <>
      <main className="main main--cart">
        <section className="card stitch stitch--emerald stitch--solid" aria-labelledby="store-heading">
          <div className="card__head">
            <div>
              <p className="eyebrow">
                <span className="dot" aria-hidden="true" />
                Price list
              </p>
              <h1 className="card__title" id="store-heading">{store.shopName || 'Price list'}</h1>
            </div>
            <span className="chip chip--emerald">
              {store.items.length} {store.items.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <ul className="order-list" aria-label="Items and prices">
            {store.items.map((item, i) => {
              const quantity = quantities[i] ?? 0;
              return (
                <li className="order-row" key={`${i}-${item.name}`}>
                  <span className="order-row__item">
                    <span className="order-row__name">{item.name}</span>
                    <span className="order-row__price tnum">{formatPrice(item.price, currency)} each</span>
                  </span>
                  <span className="order-row__controls">
                    <span className="qty" role="group" aria-label={`Quantity of ${item.name}`}>
                      <button
                        type="button"
                        className="qty__btn"
                        onClick={() => change(i, -1)}
                        disabled={quantity === 0}
                        aria-label={`One less ${item.name}`}
                      >
                        −
                      </button>
                      <span className="qty__value tnum">{quantity}</span>
                      <button
                        type="button"
                        className="qty__btn"
                        onClick={() => change(i, 1)}
                        disabled={quantity >= cart.MAX_QUANTITY}
                        aria-label={`One more ${item.name}`}
                      >
                        +
                      </button>
                    </span>
                    <span className={`order-row__total tnum${quantity === 0 ? ' order-row__total--zero' : ''}`}>
                      {formatPrice(cart.lineTotal(item.price, quantity, currency), currency)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="perf" aria-hidden="true" />

          <div className="stack stack--sm">
            <div className="row-between">
              <span className="chip">Prices in {currency}</span>
              <span className="chip chip--emerald">
                <span aria-hidden="true">🔒</span> Price-lock <code>{store.tag}</code>
              </span>
            </div>
            <p className="hint">
              The shop signed these prices with its own key. When you order, the shop checks your
              order against them.
            </p>
            <p className="hint">
              {store.phone
                ? "Order on WhatsApp opens a chat with the shop, with your order and total typed out. Nothing is sent until you press send."
                : "Order on WhatsApp opens WhatsApp with your order and total typed out. Pick the shop's chat, then press send."}
            </p>
          </div>
        </section>
      </main>

      <div className="cart-bar" role="region" aria-label="Your order">
        <div className="cart-bar__inner">
          <div className="cart-bar__sum" aria-live="polite">
            <span className="cart-bar__count">
              {count === 0 ? 'No items yet' : `${count} ${count === 1 ? 'item' : 'items'}`}
            </span>
            <span className="cart-bar__total tnum">
              Total <span className="cart-bar__amount">{formatPrice(total, currency)}</span>
            </span>
          </div>
          {orderUrl ? (
            <a className="btn btn--primary cart-bar__order" href={orderUrl} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">💬</span>
              Order on WhatsApp
            </a>
          ) : (
            <button type="button" className="btn btn--primary cart-bar__order" disabled>
              <span aria-hidden="true">💬</span>
              Order on WhatsApp
            </button>
          )}
        </div>
      </div>
    </>
  );
}
