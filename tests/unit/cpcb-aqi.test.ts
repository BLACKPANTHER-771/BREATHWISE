import { describe, it, expect } from 'vitest';
import { calculateSubIndex, calculateCpcbAqi } from './cpcb-aqi';

describe('CPCB National AQI Calculation Engine', () => {
  it('correctly calculates PM2.5 sub-index based on CPCB breakpoints', () => {
    // 0 - 30 -> 0 - 50 (Good)
    expect(calculateSubIndex('pm25', 15)?.subIndex).toBe(25);
    expect(calculateSubIndex('pm25', 15)?.category).toBe('good');

    // 31 - 60 -> 51 - 100 (Satisfactory)
    expect(calculateSubIndex('pm25', 60)?.subIndex).toBe(100);
    expect(calculateSubIndex('pm25', 60)?.category).toBe('satisfactory');

    // 91 - 120 -> 201 - 300 (Poor)
    // 116 ug/m3 -> 286 (Poor)
    expect(calculateSubIndex('pm25', 116)?.subIndex).toBe(286);
    expect(calculateSubIndex('pm25', 116)?.category).toBe('poor');
  });

  it('correctly calculates PM10 sub-index based on CPCB breakpoints', () => {
    // 101 - 250 -> 101 - 200 (Moderate)
    // 192 ug/m3 -> 161 (Moderate)
    expect(calculateSubIndex('pm10', 192)?.subIndex).toBe(161);
    expect(calculateSubIndex('pm10', 192)?.category).toBe('moderate');
  });

  it('correctly calculates NO2 sub-index', () => {
    // 41 - 80 -> 51 - 100 (Satisfactory)
    // 42 ug/m3 -> 52 (Satisfactory)
    expect(calculateSubIndex('no2', 42)?.subIndex).toBe(52);
    expect(calculateSubIndex('no2', 42)?.category).toBe('satisfactory');
  });

  it('enforces CPCB completeness criteria (minimum 3 pollutants with PM2.5 or PM10)', () => {
    const insufficient = calculateCpcbAqi([
      { name: 'pm25', value: 116, unit: 'µg/m³' },
    ]);
    expect(insufficient.status).toBe('insufficient_data');

    const valid = calculateCpcbAqi([
      { name: 'pm25', value: 116, unit: 'µg/m³' },
      { name: 'pm10', value: 192, unit: 'µg/m³' },
      { name: 'no2', value: 42, unit: 'µg/m³' },
    ]);
    expect(valid.status).toBe('valid');
    expect(valid.aqi).toBe(286);
    expect(valid.dominantPollutant).toBe('pm25');
    expect(valid.category).toBe('poor');
  });
});
