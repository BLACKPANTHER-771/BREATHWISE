# BreatheWise — Testing Strategy & Verification Report

## 1. CPCB NAQI Engine Unit Testing

All calculation logic conforms to the **Central Pollution Control Board (CPCB) NAQI 2014 Standard**:
- $I_p = \frac{I_{hi} - I_{lo}}{BP_{hi} - BP_{lo}} \times (C_p - BP_{lo}) + I_{lo}$
- Sub-index tests executed for PM2.5, PM10, NO2, SO2, CO, and O3.
- Completeness rule: requires at least 3 valid pollutant sub-indices, with at least one particulate indicator (PM2.5 or PM10). If not met, returns `insufficient_data`.

### Verified Test Cases:
| Pollutant | Concentration | Expected Sub-index | Calculated Sub-index | Category | Status |
|---|---|---|---|---|---|
| PM2.5 | 15 µg/m³ | 25 | 25 | Good | **PASS** |
| PM2.5 | 60 µg/m³ | 100 | 100 | Satisfactory | **PASS** |
| PM2.5 | 116 µg/m³ | 286 | 286 | Poor | **PASS** |
| PM10 | 192 µg/m³ | 161 | 161 | Moderate | **PASS** |
| NO2 | 42 µg/m³ | 52 | 52 | Satisfactory | **PASS** |
| Minimum 3 pollutants rule | 1 pollutant input | `insufficient_data` | `insufficient_data` | - | **PASS** |

---

## 2. OpenAQ v3 Integration Tests

- Verified API connectivity to `https://api.openaq.org/v3` with `X-API-Key` authentication.
- Bounding box discovery (`76.8, 28.3, 77.5, 28.9`) discovered 100 monitoring locations in Delhi NCR.
- Verified 65 active continuous stations with reporting in 2026.
- Anand Vihar (`ID: 235`), ITO (`ID: 5613`), R K Puram (`ID: 17`), Punjabi Bagh (`ID: 50`), Rohini (`ID: 10831`), and Dwarka (`ID: 6931`) verified.

---

## 3. Build & Cloudflare Tests

- Standard Next.js Build: `npm run build` -> **0 errors**.
- Cloudflare OpenNext Worker Build: `npm run build:cloudflare` -> **0 errors**. Worker generated in `.open-next/worker.js`.
