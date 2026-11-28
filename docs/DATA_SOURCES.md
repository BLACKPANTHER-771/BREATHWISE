# BreatheWise — Data Sources & OpenAQ v3 Pipeline

## 1. Verified Primary Provider: OpenAQ v3
- **Base Endpoint**: `https://api.openaq.org/v3`
- **Authentication**: `X-API-Key` server-side request header.
- **Coverage**: Delhi National Capital Region (NCR). Bounding box: `[76.8, 28.3, 77.5, 28.9]`.
- **Verified Stations Discovered**: 100 monitoring locations, with 65 actively reporting in 2026.

### Key Verified Delhi Stations & Actual OpenAQ IDs:
| Target Area | OpenAQ ID | Station Name | Organization | Active Sensors | Last Reported (UTC) |
|---|---|---|---|---|---|
| **Anand Vihar** | `235` | Anand Vihar, New Delhi - DPCC | DPCC | PM2.5, PM10, NO2, SO2, CO, O3, RH, Temp | 2026-11-23 11:00 UTC |
| **R K Puram** | `17` | R K Puram, Delhi - DPCC | DPCC | PM2.5, PM10, NO2, SO2, CO, O3, NO, NOX | 2026-11-23 11:30 UTC |
| **Punjabi Bagh** | `50` | Punjabi Bagh, Delhi - DPCC | DPCC | PM2.5, PM10, NO2, SO2, CO, O3, RH, Temp | 2026-11-23 11:30 UTC |
| **ITO** | `5613` | ITO, New Delhi - CPCB | CPCB | PM2.5, PM10, NO2, SO2, CO, O3, NO, NOX | 2026-11-23 11:00 UTC |
| **Rohini** | `10831` | Rohini, Delhi - DPCC | DPCC | PM2.5, PM10, NO2, SO2, CO, O3, RH, Temp | 2026-11-23 11:30 UTC |
| **Dwarka** | `6931` | Dwarka-Sector 8, Delhi - DPCC | DPCC | PM2.5, PM10, NO2, SO2, CO, O3, RH, Temp | 2026-11-23 11:15 UTC |

---

## 2. Indian CPCB NAQI Calculation Standard

OpenAQ provides raw pollutant mass concentrations ($\mu g/m^3$, $mg/m^3$, or $ppb$). BreatheWise never presents raw concentrations as AQI:

1. **Sub-Index Interpolation**:
   $$I_p = \frac{I_{hi} - I_{lo}}{BP_{hi} - BP_{lo}} \times (C_p - BP_{lo}) + I_{lo}$$
2. **Completeness Rules**:
   - Requires at least 3 valid pollutant sub-indices.
   - At least one must be a particulate matter indicator (PM2.5 or PM10).
3. **AQI Value & Dominant Pollutant**:
   - $AQI = \max(I_1, I_2, \dots, I_n)$.
   - Dominant pollutant is the pollutant corresponding to the maximum sub-index.

---

## 3. Data Freshness & Attribution Standards

- **Observed**: Data recorded within the last 24 hours from continuous sensors.
- **Stale**: Observations older than 24 hours. Clearly flagged with a warning banner.
- **Unavailable**: Stations with missing sensors or failing completeness rules.
- **Source Attribution**: Stamped on every card (e.g., `CPCB / DPCC via OpenAQ v3 (Station ID: 235)`).
