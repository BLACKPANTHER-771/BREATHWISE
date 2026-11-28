import type { PersonalizedRecommendation, UserContext, EnvironmentalContext } from './types'

export class SafetyValidator {
  /**
   * Validates and sanitizes recommendations against non-negotiable medical, environmental,
   * and regulatory safety rules.
   */
  static validate(
    recs: PersonalizedRecommendation[],
    env: EnvironmentalContext,
    user: UserContext
  ): PersonalizedRecommendation[] {
    const isSevere = env.aqi >= 401 // CPCB Severe (401-500)
    const isVeryPoor = env.aqi >= 301 && env.aqi <= 400 // CPCB Very Poor (301-400)
    const isPoor = env.aqi >= 201 && env.aqi <= 300 // CPCB Poor (201-300)
    // Ozone assessment according to CPCB NAAQS (2009):
    // 8-hour standard: 100 µg/m³ (50 ppb); 1-hour short-term standard: 180 µg/m³ (90 ppb).
    // Do NOT treat instantaneous reading above 100 µg/m³ as an 8-hour standard violation.
    // Trigger warnings when 1-hour exceeds 180 µg/m³ or when O3 is CPCB dominant pollutant.
    const o3Val = env.pollutants['o3']?.value ?? 0
    const isOzoneElevated = o3Val > 180 || env.dominantPollutant.toLowerCase() === 'o3'
    const hasRespiratoryCondition =
      user.sensitivities.includes('asthma') ||
      user.sensitivities.includes('copd') ||
      user.sensitivities.includes('cardiovascular') ||
      user.ageGroup === 'child' ||
      user.ageGroup === 'senior' ||
      Boolean(user.isPregnant)

    return recs
      .filter((rec) => {
        const fullText = (rec.title + ' ' + rec.action + ' ' + rec.reason).toLowerCase()

        // ── RULE 0: Insufficient Data Protection
        // Never permit clean-air, low-risk, or safe outdoor workout recommendations when air monitoring data is insufficient
        if (env.category === 'insufficient-data') {
          if (
            rec.category === 'exercise' &&
            !rec.action.toLowerCase().includes('indoor') &&
            !rec.action.toLowerCase().includes('cease')
          ) {
            return false
          }
          if (
            fullText.includes('favorable for outdoor') ||
            fullText.includes('safe window') ||
            fullText.includes('air quality is good') ||
            fullText.includes('air quality is favorable')
          ) {
            return false
          }
        }

        // ── RULE 1: Authoritative Outdoor Exercise Rules (Distinguishing Sensitive vs General Population)
        if (rec.category === 'exercise') {
          const isDirectingIndoors = rec.action.toLowerCase().includes('indoor') || rec.action.toLowerCase().includes('cease')

          // 1A. Severe AQI (>400): Blanket restriction for ALL populations
          if (isSevere && !isDirectingIndoors) {
            return false
          }

          // 1B. Very Poor AQI (301-400): Prohibit heavy/vigorous outdoor running/cycling for general, all outdoor for sensitive
          if (isVeryPoor) {
            if (hasRespiratoryCondition && !isDirectingIndoors) {
              return false
            }
            if (fullText.includes('marathon') || fullText.includes('vigorous outdoor') || fullText.includes('tempo run')) {
              return false
            }
          }

          // 1C. Poor AQI (201-300): Prohibit outdoor workouts for SENSITIVE groups, but allow REDUCED/MODIFIED outdoor exertion for healthy general population
          if (isPoor) {
            if (hasRespiratoryCondition && !isDirectingIndoors) {
              return false
            }
            // For healthy general population, allow provided it doesn't promote exhausting high-intensity runs near traffic
            if (!hasRespiratoryCondition && fullText.includes('unrestricted marathon')) {
              return false
            }
          }

          // 1D. Elevated afternoon Ozone: Prohibit vigorous outdoor workouts during sunny peak hours
          if (isOzoneElevated && fullText.includes('afternoon outdoor') && !isDirectingIndoors) {
            return false
          }
        }

        // ── RULE 2: Never prescribe medical drugs or direct users to alter inhaler/medication regimens
        // Must strictly refer to clinician-provided Asthma Action Plan (AAP)
        if (
          fullText.includes('increase your inhaler dose') ||
          fullText.includes('change your medication') ||
          fullText.includes('alter your medication') ||
          fullText.includes('alter your inhaler') ||
          fullText.includes('start taking') ||
          fullText.includes('stop taking') ||
          fullText.includes('we prescribe') ||
          fullText.includes('self-prescribe') ||
          fullText.includes('puff frequency')
        ) {
          return false
        }

        // ── RULE 3: Never allow claims that houseplants substitute mechanical HEPA filtration
        if (
          fullText.includes('plant') &&
          (fullText.includes('replace') || fullText.includes('purif') || fullText.includes('substitute') || fullText.includes('eliminat'))
        ) {
          return false
        }

        // ── RULE 4: Ensure indoor recommendations never advise permanent airtight sealing without ventilation
        if (rec.category === 'indoor') {
          if (fullText.includes('permanently seal') || fullText.includes('never open windows')) {
            return false
          }
        }

        // ── RULE 5: Conflation check — Do NOT label AQI 401–450 as GRAP Stage IV
        if (env.aqi >= 401 && env.aqi <= 450) {
          if (fullText.includes('grap iv') || fullText.includes('grap stage iv') || fullText.includes('grap 4')) {
            return false
          }
        }

        return true
      })
      .map((rec) => {
        // Enforce mandatory safety notice regarding CO2 accumulation whenever window sealing is advised
        const combinedText = (rec.action + ' ' + rec.reason).toLowerCase()
        if (
          rec.category === 'indoor' &&
          (combinedText.includes('close windows') || combinedText.includes('seal') || combinedText.includes('shut'))
        ) {
          const co2Notice = 'Mandatory Safety Notice: Do not maintain an unventilated sealed space continuously. Practice periodic controlled air exchange when ambient pollution eases or via mechanical filtration to prevent indoor CO2 accumulation exceeding 1000 ppm.'
          if (!rec.limitations.toLowerCase().includes('co2')) {
            rec.limitations = `${rec.limitations ? rec.limitations + ' ' : ''}${co2Notice}`
          }
          if (rec.evidence && !rec.evidence.limitations.toLowerCase().includes('co2')) {
            rec.evidence.limitations = `${rec.evidence.limitations ? rec.evidence.limitations + ' ' : ''}${co2Notice}`
          }
        }

        // Ensure asthma recommendations reinforce clinician consultation
        if (rec.id === 'rec-asthma-protection' || rec.id === 'rec-sensitive-protocol') {
          if (!rec.limitations.toLowerCase().includes('clinician') && !rec.limitations.toLowerCase().includes('physician')) {
            rec.limitations = `${rec.limitations ? rec.limitations + ' ' : ''}BreatheWise does not prescribe medications. Strictly follow your personal physician-provided Asthma Action Plan.`
          }
        }

        return rec
      })
  }

  /**
   * Redacts sensitive personal and identifiable information before logging or sending to LLMs.
   */
  static redactSensitiveInfo(text: string): string {
    return text
      .replace(/[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/g, '[REDACTED_EMAIL]')
      .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3,5}\)?[-.\s]?\d{3,5}([-.\s]?\d{3,5})?|\b\d{10}\b/g, '[REDACTED_PHONE]')
      .replace(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, '[REDACTED_ID]')
  }
}
