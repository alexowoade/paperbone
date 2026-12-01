# Paperbone Vision Evaluation Report

Generated: 2026-12-01T03:27:48.114Z

**Verdict: FAIL**

- Eval version: `items-only-v1`. New eval: output shape changed. The prompt no longer asks for boundingBoxes or text; it asks for item names and prices (price lists, menus, receipts) or event title, date and venue (flyers). Pass thresholds unchanged.
- Primary: Gemini `gemini-3.5-flash-lite`, JSON response type
- Fallback: Gemini `gemini-3.8-flash`, JSON response type
- Images: 9 evaluated (7 price lists, 2 event flyers), re-encoded to JPEG with a 2000px maximum edge
- Labels: `eval-images/labels.json`, 0 of 9 still draft; 34 downloaded images excluded (reasons in labels.json)
- Spacing: 61000 ms between images, 60000 ms request timeout

## Pass criteria

| Check | Threshold | Result | Status |
| --- | --- | --- | --- |
| Labelled images evaluated | ≥ 9 | 9 | ✅ pass |
| Labels reviewed (not draft) | all | 9 of 9 | ✅ pass |
| Answered by primary or fallback | ≥ 85.0% | 100.0% | ✅ pass |
| Type accuracy | ≥ 85.0% | 100.0% | ✅ pass |
| Item precision | ≥ 85.0% | 80.2% | ❌ fail |
| Item recall | ≥ 70.0% | 74.3% | ✅ pass |
| Price-edit rate | ≤ 10.0% | 19.8% | ❌ fail |

## Providers and failover

| Outcome | Images |
| --- | --- |
| Answered by gemini-3.5-flash-lite | 9 |
| Answered by gemini-3.8-flash after gemini-3.5-flash-lite failed | 0 |
| No model answered (manual Tap-to-Fix) | 0 |

| Latency (whole cascade per image) | Median | p95 |
| --- | --- | --- |
| Answered by gemini-3.5-flash-lite | 2552 ms | 4739 ms |
| Failover to gemini-3.8-flash (primary attempt + fallback) | n/a | n/a |
| All images | 2552 ms | 4739 ms |

Tokens used: gemini-3.5-flash-lite 16798, gemini-3.8-flash 0.

## Accuracy

| Metric | Value | Basis |
| --- | --- | --- |
| Type accuracy | 100.0% | 9 images |
| Currency accuracy | 100.0% | images whose label has a currency |
| Item precision | 80.2% | 101 correct of 126 counted predictions |
| Item recall | 74.3% | 101 correct of 136 labelled items |
| Price-edit rate | 19.8% | 25 wrong prices of 126 items found by name |
| Event field accuracy | 100.0% | title, date and venue on 2 flyers |
| Mean self-reported confidence | 88.9% | answered images |

An item is correct when its name matches a labelled item (bigram similarity ≥ 0.7) and its price is equal. Predictions on images with incomplete labels count against precision only when they match a labelled item.

## Per-image results

| Image | Type | Model | Primary failover reason | Latency | Type ok | Items correct / labelled | Wrong prices | Extra |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20-thetillrollcoltd.co.uk.jpg | price-list | gemini-3.5-flash-lite |  | 1447 ms | ✅ | 16 / 16 (partial label) | 0 | - |
| 23-i.pinimg.com.jpg | price-list | gemini-3.5-flash-lite |  | 4739 ms | ✅ | 28 / 28 | 0 | 0 |
| 34-mlyx2uz0zaat.i.optimole.com.webp | event-flyer | gemini-3.5-flash-lite |  | 1722 ms | ✅ | 3 / 3 fields | 0 | 0 |
| 40-images-pw.pixieset.com.jpg | event-flyer | gemini-3.5-flash-lite |  | 2200 ms | ✅ | 3 / 3 fields | 0 | 0 |
| 43-blog.revenuehawk.io.jpg | price-list | gemini-3.5-flash-lite |  | 2796 ms | ✅ | 29 / 37 (partial label) | 7 | - |
| 44-r.r10s.jp.webp | price-list | gemini-3.5-flash-lite |  | 2552 ms | ✅ | 11 / 11 (partial label) | 0 | - |
| 49-kyuedo.com.webp | price-list | gemini-3.5-flash-lite |  | 1053 ms | ✅ | 0 / 6 (partial label) | 0 | - |
| 50-theprintery.com.webp | price-list | gemini-3.5-flash-lite |  | 3247 ms | ✅ | 15 / 22 (partial label) | 5 | - |
| 53-cdn.actualno.eu.webp | price-list | gemini-3.5-flash-lite |  | 2988 ms | ✅ | 2 / 16 (partial label) | 13 | - |

## Mismatches

Use these to check the labels as well as the model.

### 43-blog.revenuehawk.io.jpg

- Wrong price: Royal Pizza: expected 25.5, got 29.5
- Wrong price: Smoothie: expected 9, got 12
- Wrong price: Kombucha: expected 10, got 7
- Wrong price: Milk shake: expected 8, got 10
- Wrong price: Basil Lemonade Punch: expected 9.5, got 8
- Wrong price: Ginger-Peach Soda: expected 8, got 9.5
- Wrong price: Non-Alcoholic Sangria: expected 7, got 8
- Missed (1): Frappuccino

### 49-kyuedo.com.webp

- Missed (6): Steamed Chicken Xiao Long Bao; Steamed Shrimp & Pork Dumplings; Steamed Vegetable & Pork Dumplings; Steamed Vegetarian Dumplings; Steamed Shrimp & Pork Shaomai; Prawn & Chinese Spring Roll (3pcs)

### 50-theprintery.com.webp

- Wrong price: Kip loempia's/Chicken egg rolls: expected 5.5, got 3.5
- Wrong price: Gefrituurde kipwonton/fried chicken wonton: expected 5.5, got 4.5
- Wrong price: Lenterollen/Springrolls: expected 6.5, got 4.5
- Wrong price: Aspergesoep/Asparagus soup: expected 7, got 5.5
- Wrong price: Vermicelli/rijstmaaltijd spek/Grilled pork vermicelli: expected 14, got 13
- Missed (2): Rijstmaaltijd Kip Kerrie; Vietnamese pannenkoek

### 53-cdn.actualno.eu.webp

- Wrong price: Kackavalj Krstas Premia: expected 234.08, got 189.99
- Wrong price: Kvasac Dr Oetker 7g: expected 36.99, got 49.99
- Wrong price: Pahuljice Jecmene NP 25: expected 49.99, got 26.99
- Wrong price: Suvi pekarski kvasac 10g: expected 26.99, got 288.1
- Wrong price: Prokelj 500g: expected 189.99, got 248.99
- Wrong price: Sir President Somborska: expected 248.99, got 49.99
- Wrong price: Pirinac dugo zrno Premia: expected 118.99, got 53.19
- Wrong price: Banana: expected 176.03, got 170.03
- Wrong price: Porod.zlatni hleb sem.Mix: expected 99.99, got 134.09
- Wrong price: Pahuljice razane NP 250g: expected 49.99, got 118.99
- Wrong price: Pecurke miks za gulas d.: expected 119.99, got 36.99
- Wrong price: Mortadela masl.Pik 5.5kg: expected 208.3, got 189.99
- Wrong price: Pecurke bukovace200g Maxi: expected 109.99, got 119.99
- Missed (1): Pivo Grimb.0.5L

