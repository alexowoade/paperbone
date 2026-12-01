/**
 * The buyer's storefront, served on the viewer origin (snapshop-view.pages.dev). It reads the store
 * from the URL fragment and shows it. It has no keys and calls no services.
 */

import { useEffect, useState } from 'react';
import { formatPrice } from './utils/currency.js';
import { parseStorefront } from './utils/storefront.js';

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

      <main className="main">
        {!store ? (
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
        ) : (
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

            <ul className="ledger" aria-label="Items and prices">
              {store.items.map((item, i) => (
                <li className="ledger-row" key={`${i}-${item.name}`}>
                  <span className="ledger-row__mark ledger-row__mark--high" aria-hidden="true" />
                  <span className="ledger-row__idx tnum">{i + 1}</span>
                  <span className="ledger-row__name">{item.name}</span>
                  <span className="ledger-row__leader" aria-hidden="true" />
                  <span className="ledger-row__price tnum">{formatPrice(item.price, store.currency)}</span>
                </li>
              ))}
            </ul>

            <div className="perf" aria-hidden="true" />

            <div className="stack stack--sm">
              <div className="row-between">
                <span className="chip">Prices in {store.currency}</span>
                <span className="chip chip--emerald">
                  <span aria-hidden="true">🔒</span> Price-lock <code>{store.tag}</code>
                </span>
              </div>
              <p className="hint">
                The shop signed these prices with its own key. When you order, the shop checks your
                order against them.
              </p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
