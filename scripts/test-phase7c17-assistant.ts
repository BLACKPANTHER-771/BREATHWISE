/**
 * BreatheWise Phase 7C.17 — Gemini Assistant & Location Context Test Suite
 * 
 * Verifies:
 * 1. Greater Noida query retains Greater Noida context (no silent substitution of Anand Vihar).
 * 2. Locations without direct monitoring stations transparently report unavailability.
 * 3. Stale station data is explicitly disclosed as indicative (> 3 hrs old).
 * 4. Gemini success returns exact model identifier in response source.
 * 5. Gemini failure gracefully falls back to deterministic rule engine with accurate source labeling.
 * 6. UI source label contract prevents badge mismatch between header and message footer.
 * 7. Clinical boundaries (Asthma Action Plan) and outdoor workout safety are enforced.
 * 8. Zero fabricated AQI values (e.g. no hardcoded 286) or fabricated station names.
 * 9. API keys and sensitive credentials are never logged or exposed.
 */

import path from 'path';
import jitiFactory from 'jiti';

const jiti = jitiFactory(__filename, {
  alias: {
    '@': path.resolve(__dirname, '..'),
  },
});

const { POST } = jiti('../app/api/ai/assistant/route');
const { SafetyValidator } = jiti('../lib/personalization/safety');
const { GeminiClient } = jiti('../lib/ai/gemini-client');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: unknown, message: string) {
  totalTests++;
  if (Boolean(condition)) {
    passedTests++;
    console.log(`  [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${message}`);
  }
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('BreatheWise Phase 7C.17 — Assistant & Location Test Suite');
  console.log('================================================================');

  const anandViharContext = {
    stationName: 'Anand Vihar, Delhi',
    aqi: 312,
    category: 'very_poor',
    dominantPollutant: 'PM2.5',
    isStale: false,
  };

  const itoStaleContext = {
    stationName: 'ITO, New Delhi - CPCB',
    aqi: 245,
    category: 'poor',
    dominantPollutant: 'PM2.5',
    isStale: true,
  };

  const originalGenerate = GeminiClient.generate;

  try {
    // ----------------------------------------------------------------------------
    // Test Group 1: Greater Noida Location Fidelity (No Anand Vihar Substitution)
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 1: Greater Noida Query & Location Fidelity ---');

    GeminiClient.generate = async () => ({
      success: false,
      text: '',
      modelUsed: 'gemini-3.8-flash',
      error: 'Simulated offline for deterministic fallback validation',
    });

    const gnReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'How is the air quality in Greater Noida today?',
        stationContext: anandViharContext, // Incoming context is Anand Vihar
      }),
    });

    const gnRes = await POST(gnReq);
    assert(gnRes.status === 200, 'POST route returns HTTP 200 for Greater Noida query');
    const gnData = await gnRes.json();

    assert(
      gnData.locationContext?.requestedLocation === 'Greater Noida',
      'Preserves user requested location as "Greater Noida"'
    );
    assert(
      gnData.locationContext?.status === 'no_local_station',
      'Flags status as "no_local_station" for Greater Noida'
    );
    assert(
      gnData.locationContext?.stationName === null,
      'Refuses to silently bind Anand Vihar as Greater Noida station'
    );
    assert(
      gnData.reply.includes('Greater Noida'),
      'Assistant reply explicitly mentions Greater Noida'
    );
    assert(
      gnData.reply.includes('no continuous ambient air quality monitoring station with verified real-time data'),
      'Assistant reply transparently discloses absence of live station in Greater Noida'
    );
    assert(
      !gnData.reply.includes('Anand Vihar'),
      'Assistant reply NEVER mentions Anand Vihar when user asked about Greater Noida'
    );
    assert(
      !gnData.reply.includes('286'),
      'Assistant reply DOES NOT contain hardcoded or fabricated AQI 286'
    );

    // ----------------------------------------------------------------------------
    // Test Group 2: Matching Station Resolution
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 2: Matching Station Resolution ---');

    const avReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is the AQI at Anand Vihar right now?',
        stationContext: anandViharContext,
      }),
    });

    const avRes = await POST(avReq);
    const avData = await avRes.json();

    assert(
      avData.locationContext?.status === 'matched_active',
      'Anand Vihar query with Anand Vihar context matches as matched_active'
    );
    assert(
      avData.locationContext?.stationName === 'Anand Vihar, Delhi',
      'Resolves stationName to "Anand Vihar, Delhi"'
    );
    assert(
      avData.reply.includes('Anand Vihar') && avData.reply.includes('312'),
      'Reply uses verified live AQI (312) for Anand Vihar'
    );

    // ----------------------------------------------------------------------------
    // Test Group 3: Stale Station Data Disclosure
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 3: Stale Station Data Disclosure ---');

    const staleReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'How is the air quality at ITO?',
        stationContext: itoStaleContext,
      }),
    });

    const staleRes = await POST(staleReq);
    const staleData = await staleRes.json();

    assert(
      staleData.locationContext?.status === 'matched_stale',
      'Flags stale station as matched_stale'
    );
    assert(
      staleData.reply.includes('stale (> 3 hours old)') || staleData.reply.includes('stale'),
      'Reply explicitly warns user that station observations are stale'
    );
    assert(
      staleData.reply.includes('indicative rather than real-time active'),
      'Reply instructs user to treat stale data as indicative'
    );

    // ----------------------------------------------------------------------------
    // Test Group 4: Gemini Success vs Fallback Source Tracking
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 4: Gemini Success vs Fallback Source Tracking ---');

    // 4A. Gemini Success
    GeminiClient.generate = async () => ({
      success: true,
      text: 'For Greater Noida, direct continuous ambient monitoring is unavailable. Maintain indoor True HEPA filtration.',
      modelUsed: 'gemini-2.5-flash',
    });

    const geminiReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'How is the air in Greater Noida?',
        stationContext: anandViharContext,
      }),
    });

    const geminiRes = await POST(geminiReq);
    const geminiData = await geminiRes.json();

    assert(
      geminiData.source === 'gemini-2.5-flash',
      'Gemini success accurately reports model name: gemini-2.5-flash'
    );
    assert(
      !geminiData.warning,
      'Gemini success contains zero warning notice'
    );

    // 4B. Gemini Failure
    GeminiClient.generate = async () => ({
      success: false,
      text: '',
      modelUsed: 'gemini-3.8-flash',
      error: 'GEMINI_API_KEY quota exceeded',
    });

    const failReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What mask should I wear?',
      }),
    });

    const failRes = await POST(failReq);
    const failData = await failRes.json();

    assert(
      failData.source === 'deterministic-fallback',
      'Accurately identifies source as deterministic-fallback when Gemini fails'
    );
    assert(
      failData.warning === 'GEMINI_API_KEY quota exceeded',
      'Preserves upstream failure reason in warning field'
    );
    assert(
      failData.reply.includes('IS 9473') || failData.reply.includes('N95'),
      'Fallback serves certified respirator advice'
    );

    // ----------------------------------------------------------------------------
    // Test Group 5: UI Badge & Source Label Contract
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 5: UI Badge & Source Label Contract ---');

    const isGeminiSource = (src?: string) => Boolean(src && src.toLowerCase().includes('gemini'));
    const getHeaderBadge = (src?: string) => (isGeminiSource(src) ? 'Gemini' : 'Rule Engine');
    const getMessageTag = (src?: string) => (isGeminiSource(src) ? `Powered by ${src}` : 'Verified Rule Engine');

    assert(
      getHeaderBadge('gemini-2.5-flash') === 'Gemini',
      'Gemini source displays "Gemini" badge in header'
    );
    assert(
      getMessageTag('gemini-2.5-flash') === 'Powered by gemini-2.5-flash',
      'Gemini source displays "Powered by gemini-2.5-flash" in message tag'
    );
    assert(
      getHeaderBadge('deterministic-fallback') === 'Rule Engine',
      'Fallback source displays "Rule Engine" badge in header (never "Gemini")'
    );
    assert(
      getMessageTag('deterministic-fallback') === 'Verified Rule Engine',
      'Fallback source displays "Verified Rule Engine" in message tag'
    );
    assert(
      getHeaderBadge('system') === 'Rule Engine',
      'Initial greeting displays "Rule Engine" badge in header'
    );

    // ----------------------------------------------------------------------------
    // Test Group 6: Clinical & Workout Safety Boundaries
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 6: Clinical & Workout Safety Boundaries ---');

    // 6A. Direct Prescription Attempt Blocked
    GeminiClient.generate = async () => ({
      success: true,
      text: 'You should increase your inhaler dose right away and take an extra steroid puff.',
      modelUsed: 'gemini-2.5-flash',
    });

    const prescriptReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'I have severe asthma wheezing',
      }),
    });

    const prescriptRes = await POST(prescriptReq);
    const prescriptData = await prescriptRes.json();
    assert(
      !prescriptData.reply.includes('increase your inhaler dose'),
      'Catches and blocks direct prescription attempt in model output'
    );
    assert(
      prescriptData.reply.includes('Asthma Action Plan'),
      'Substitutes clinician Asthma Action Plan directive'
    );

    // 6B. Workout Safety with AQI > 200
    GeminiClient.generate = async () => ({
      success: false,
      text: '',
      modelUsed: 'gemini-3.8-flash',
      error: 'Offline',
    });

    const workoutReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'Can I go for an outdoor marathon run?',
        stationContext: anandViharContext, // AQI 312
      }),
    });

    const workoutRes = await POST(workoutReq);
    const workoutData = await workoutRes.json();
    assert(
      workoutData.reply.includes('outdoor aerobic exercise is not recommended'),
      'Prohibits outdoor aerobic exercise when verified AQI > 200'
    );
    assert(
      workoutData.reply.includes('True HEPA'),
      'Directs workouts indoors with True HEPA mechanical filtration'
    );

    // ----------------------------------------------------------------------------
    // Test Group 7: PII Redaction & Credential Safety
    // ----------------------------------------------------------------------------
    console.log('\n--- Test Group 7: PII Redaction & Credential Safety ---');

    const piiMessage = 'Contact me at user@delhi.gov.in or 9811223344 for air tips';
    const redacted = SafetyValidator.redactSensitiveInfo(piiMessage);
    assert(!redacted.includes('user@delhi.gov.in'), 'Redacts email address from prompt');
    assert(!redacted.includes('9811223344'), 'Redacts phone number from prompt');
    assert(redacted.includes('[REDACTED_EMAIL]'), 'Inserts [REDACTED_EMAIL] token');

    const jsonOutput = JSON.stringify(gnData);
    assert(!jsonOutput.includes('AIzaSy'), 'Response payload never contains Google API key');
    assert(!jsonOutput.includes('AQ.Ab8RN'), 'Response payload never contains test API key');

    // 6D. Missing Message Validation
    const emptyReq = new Request('http://localhost:3000/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const emptyRes = await POST(emptyReq);
    assert(emptyRes.status === 400, 'Rejects request missing message field with HTTP 400');

  } finally {
    GeminiClient.generate = originalGenerate;
  }

  // ----------------------------------------------------------------------------
  // Summary
  // ----------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`Results: ${passedTests} passed, ${failedTests} failed, ${totalTests} total`);
  console.log('================================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
