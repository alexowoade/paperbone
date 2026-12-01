# Paperbone Vision Evaluation Report

Generated: 2026-12-01T19:25:52.922Z

**Verdict: FAIL**

- Eval version: `event-times-v1`. New eval: prompt and output shape changed. Flyers now also return startTime, endTime and an IANA timezone, and the date may be a range. Item scoring, flyer scoring (title, date, venue) and pass thresholds are unchanged; times and time zones are not labelled, so they are not scored.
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
| Item precision | ≥ 85.0% | 80.5% | ❌ fail |
| Item recall | ≥ 70.0% | 75.7% | ✅ pass |
| Price-edit rate | ≤ 10.0% | 19.5% | ❌ fail |

## Providers and failover

| Outcome | Images |
| --- | --- |
| Answered by gemini-3.5-flash-lite | 9 |
| Answered by gemini-3.8-flash after gemini-3.5-flash-lite failed | 0 |
| No model answered (manual Tap-to-Fix) | 0 |

| Latency (whole cascade per image) | Median | p95 |
| --- | --- | --- |
| Answered by gemini-3.5-flash-lite | 2424 ms | 3913 ms |
| Failover to gemini-3.8-flash (primary attempt + fallback) | n/a | n/a |
| All images | 2424 ms | 3913 ms |

Tokens used: gemini-3.5-flash-lite 17802, gemini-3.8-flash 0.

## Accuracy

| Metric | Value | Basis |
| --- | --- | --- |
| Type accuracy | 100.0% | 9 images |
| Currency accuracy | 100.0% | images whose label has a currency |
| Item precision | 80.5% | 103 correct of 128 counted predictions |
| Item recall | 75.7% | 103 correct of 136 labelled items |
| Price-edit rate | 19.5% | 25 wrong prices of 128 items found by name |
| Event field accuracy | 100.0% | title, date and venue on 2 flyers |
| Mean self-reported confidence | 88.3% | answered images |

An item is correct when its name matches a labelled item (bigram similarity ≥ 0.7) and its price is equal. Predictions on images with incomplete labels count against precision only when they match a labelled item.

## Per-image results

| Image | Type | Model | Primary failover reason | Latency | Type ok | Items correct / labelled | Wrong prices | Extra |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20-thetillrollcoltd.co.uk.jpg | price-list | gemini-3.5-flash-lite |  | 2424 ms | ✅ | 9 / 16 (partial label) | 7 | - |
| 23-i.pinimg.com.jpg | price-list | gemini-3.5-flash-lite |  | 3913 ms | ✅ | 28 / 28 | 0 | 0 |
| 34-mlyx2uz0zaat.i.optimole.com.webp | event-flyer | gemini-3.5-flash-lite |  | 1533 ms | ✅ | 3 / 3 fields | 0 | 0 |
| 40-images-pw.pixieset.com.jpg | event-flyer | gemini-3.5-flash-lite |  | 1397 ms | ✅ | 3 / 3 fields | 0 | 0 |
| 43-blog.revenuehawk.io.jpg | price-list | gemini-3.5-flash-lite |  | 2716 ms | ✅ | 32 / 37 (partial label) | 4 | - |
| 44-r.r10s.jp.webp | price-list | gemini-3.5-flash-lite |  | 1687 ms | ✅ | 11 / 11 (partial label) | 0 | - |
| 49-kyuedo.com.webp | price-list | gemini-3.5-flash-lite |  | 1119 ms | ✅ | 1 / 6 (partial label) | 0 | - |
| 50-theprintery.com.webp | price-list | gemini-3.5-flash-lite |  | 2852 ms | ✅ | 18 / 22 (partial label) | 3 | - |
| 53-cdn.actualno.eu.webp | price-list | gemini-3.5-flash-lite |  | 3293 ms | ✅ | 4 / 16 (partial label) | 11 | - |

## Mismatches

Use these to check the labels as well as the model.

### 20-thetillrollcoltd.co.uk.jpg

- Wrong price: TOMATO PUREE: expected 0.24, got 1.99
- Wrong price: DRIED PINEAPPLE: expected 1.99, got 0.21
- Wrong price: CHOPPED TOMATOES: expected 0.21, got 0.76
- Wrong price: SKIMMED MILK: expected 0.76, got 1.97
- Wrong price: BREADED HAM: expected 1.97, got 1.49
- Wrong price: WHOLEWHEAT FUSILLI: expected 1.49, got 0.89
- Wrong price: GRNRY BAPS: expected 0.89, got 1.25

### 43-blog.revenuehawk.io.jpg

- Wrong price: Royal Pizza: expected 25.5, got 29.5
- Wrong price: Strawberry-Lemon Punch: expected 9.5, got 8
- Wrong price: Raspberry Frost Soda: expected 8, got 9.5
- Wrong price: Cappucino: expected 10, got 12
- Missed (1): Frappuccino

### 49-kyuedo.com.webp

- Missed (5): Steamed Chicken Xiao Long Bao; Steamed Shrimp & Pork Dumplings; Steamed Vegetable & Pork Dumplings; Steamed Vegetarian Dumplings; Steamed Shrimp & Pork Shaomai

### 50-theprintery.com.webp

- Wrong price: Kip loempia's/Chicken egg rolls: expected 5.5, got 3.5
- Wrong price: Aspergesoep/Asparagus soup: expected 7, got 5.5
- Wrong price: Lenterollen/Springrolls: expected 6.5, got 4.5
- Missed (1): Vietnamese pannenkoek

### 53-cdn.actualno.eu.webp

- Wrong price: Kackavalj Krstas Premia: expected 234.08, got 189.99
- Wrong price: Kvasac Dr Oetker 7g: expected 36.99, got 49.99
- Wrong price: Pahuljice Jecmene NP 25: expected 49.99, got 26.99
- Wrong price: Suvi pekarski kvasac 10g: expected 26.99, got 288.18
- Wrong price: Prokelj 500g: expected 189.99, got 248.99
- Wrong price: Sir President Somborska: expected 248.99, got 49.99
- Wrong price: Pahuljice razane NP 250g: expected 49.99, got 118.99
- Wrong price: Pirinac dugo zrno Premia: expected 118.99, got 53.19
- Wrong price: Banana: expected 176.03, got 134.99
- Wrong price: Pecurke miks za gulas d.: expected 119.99, got 36.99
- Wrong price: Pecurke bukovace200g Maxi: expected 109.99, got 119.99
- Missed (1): Mortadela masl.Pik 5.5kg

