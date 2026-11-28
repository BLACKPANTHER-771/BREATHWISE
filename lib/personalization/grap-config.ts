/**
 * CAQM Graded Response Action Plan (GRAP) for Delhi-NCR
 * Versioned, configurable statutory schedule configuration.
 *
 * Statutory Baseline Reference:
 * - Commission for Air Quality Management in NCR & Adjoining Areas (CAQM)
 * - Direction No. 77 (F. No. A-11011/1/2021-CAQM), dated October 6, 2023
 * - Official CAQM Portal: https://caqm.nic.in
 *
 * Important Administrative Designation:
 * Any forward-looking September 2026 schedule is designated as:
 * "Provisional administrative schedule — subject to formal CAQM Sub-Committee executive orders"
 */

export interface GrapStageConfig {
  stage: number
  name: string
  subTitle: string
  cpcbCategory: 'poor' | 'very-poor' | 'severe'
  minAqi: number
  maxAqi: number
  statutoryDirectivesSummary: string
  publicAdvisory: string
}

export interface GrapSchedule {
  version: string
  scheduleDate: string
  authoritativeBody: 'Commission for Air Quality Management in NCR & Adjoining Areas (CAQM)'
  statutoryReference: string
  officialUrl: string
  provisionalNotice: string
  stages: Record<string, GrapStageConfig>
}

export const CAQM_GRAP_SCHEDULE_SEPTEMBER_2026: GrapSchedule = {
  version: 'CAQM-GRAP-Revised-September-2026',
  scheduleDate: 'September 2026 (Provisional)',
  authoritativeBody: 'Commission for Air Quality Management in NCR & Adjoining Areas (CAQM)',
  statutoryReference:
    'CAQM Direction No. 77 (F. No. A-11011/1/2021-CAQM), dated October 6, 2023; official portal: https://caqm.nic.in',
  officialUrl: 'https://caqm.nic.in',
  provisionalNotice:
    'Provisional administrative schedule — subject to formal CAQM Sub-Committee executive orders',
  stages: {
    stage1: {
      stage: 1,
      name: 'GRAP Stage I',
      subTitle: 'Poor Air Quality',
      cpcbCategory: 'poor',
      minAqi: 201,
      maxAqi: 300,
      statutoryDirectivesSummary:
        'Mechanized road sweeping, water sprinkling at dust hotspots, anti-smog guns at construction sites >500 sqm, strict enforcement of PUC norms.',
      publicAdvisory:
        'Keep vehicle engines tuned, maintain proper tire pressure, avoid open burning of waste.',
    },
    stage2: {
      stage: 2,
      name: 'GRAP Stage II',
      subTitle: 'Very Poor Air Quality',
      cpcbCategory: 'very-poor',
      minAqi: 301,
      maxAqi: 400,
      statutoryDirectivesSummary:
        'Ban on diesel generator sets (except essential services), augmented CNG/electric bus and metro services, enhanced parking fees to discourage private vehicle usage.',
      publicAdvisory:
        'Use public transport (Metro/CNG buses), minimize personal motorized travel, avoid outdoor exertion for vulnerable groups.',
    },
    stage3: {
      stage: 3,
      name: 'GRAP Stage III',
      subTitle: 'Severe Air Quality',
      cpcbCategory: 'severe',
      minAqi: 401,
      maxAqi: 450,
      statutoryDirectivesSummary:
        'Prohibition of construction and demolition activities (with exemptions for essential public infrastructure), restrictions on BS-III petrol and BS-IV diesel LMVs in Delhi-NCR, discontinuation of in-person classes for primary schools (at state discretion).',
      publicAdvisory:
        'Work from home where feasible, avoid all non-essential outdoor travel, maintain purified indoor air sanctuary.',
    },
    stage4: {
      stage: 4,
      name: 'GRAP Stage IV',
      subTitle: 'Severe+ Air Quality',
      cpcbCategory: 'severe',
      minAqi: 451,
      maxAqi: 500,
      statutoryDirectivesSummary:
        'Ban on entry of non-Delhi registered commercial trucks (except clean fuels / essential goods), closure of linear construction projects (highways, flyovers), hybrid/remote work directives for 50% public and private workforce.',
      publicAdvisory:
        'Stay indoors, eliminate all outdoor physical activities, children, elderly and those with respiratory/cardiac ailments must stay strictly indoors.',
    },
  },
}

/**
 * Returns the currently active GRAP schedule, allowing overrides via environment variables.
 */
export function getActiveGrapSchedule(): GrapSchedule {
  const version = process.env.CAQM_GRAP_VERSION || 'CAQM-GRAP-Revised-September-2026'
  return {
    ...CAQM_GRAP_SCHEDULE_SEPTEMBER_2026,
    version,
  }
}

export interface GrapStatusEvaluation {
  scheduleVersion: string
  applicableStage: GrapStageConfig | null
  isStatutorilyActive: boolean
  statutoryReference: string
  officialUrl: string
  provisionalNotice: string
  statutorySourceNotice: string
  distinctionFromCpcb: string
}

/**
 * Evaluates the GRAP stage based on current AQI and statutory status.
 *
 * CRITICAL STATUTORY DISTINCTION:
 * CPCB NAQI is a diagnostic environmental measurement index (e.g. AQI 401-500 is descriptive "Severe").
 * CAQM GRAP is an administrative enforcement framework under Direction No. 77 that requires formal gazette notification
 * by the CAQM Sub-Committee. An instantaneous single-station reading of 410 does NOT automatically
 * mean GRAP Stage III/IV has been legally invoked region-wide.
 */
export function evaluateGrapStatus(aqi: number, category?: string): GrapStatusEvaluation {
  const schedule = getActiveGrapSchedule()
  const activeOrder = process.env.CAQM_ACTIVE_GRAP_STAGE?.toLowerCase()

  if (category === 'insufficient-data' || aqi === null || aqi === undefined || isNaN(aqi)) {
    return {
      scheduleVersion: schedule.version,
      applicableStage: null,
      isStatutorilyActive: false,
      statutoryReference: schedule.statutoryReference,
      officialUrl: schedule.officialUrl,
      provisionalNotice: schedule.provisionalNotice,
      statutorySourceNotice: `Statutory restrictions depend on formal administrative notification by the Commission for Air Quality Management (CAQM).`,
      distinctionFromCpcb: 'Current monitoring data is insufficient to compute an official CPCB AQI.',
    }
  }

  let applicableStage: GrapStageConfig | null = null

  if (aqi >= 451) {
    applicableStage = schedule.stages.stage4
  } else if (aqi >= 401) {
    applicableStage = schedule.stages.stage3
  } else if (aqi >= 301) {
    applicableStage = schedule.stages.stage2
  } else if (aqi >= 201) {
    applicableStage = schedule.stages.stage1
  }

  const isStatutorilyActive = Boolean(
    activeOrder &&
      applicableStage &&
      (activeOrder === `stage${applicableStage.stage}` || activeOrder === `stage-${applicableStage.stage}`)
  )

  const distinctionFromCpcb = applicableStage
    ? `Current CPCB AQI is ${aqi} (${applicableStage.cpcbCategory.toUpperCase()} Category). Under CAQM schedule (${schedule.scheduleDate}), this aligns with ${applicableStage.name} (${applicableStage.subTitle}, AQI ${applicableStage.minAqi}–${applicableStage.maxAqi}).`
    : `Current CPCB AQI is ${aqi} (Below GRAP Stage I activation threshold of 201).`

  const statutorySourceNotice = isStatutorilyActive
    ? `Official CAQM administrative order actively invokes ${applicableStage?.name} across Delhi-NCR pursuant to Direction No. 77.`
    : `Threshold corresponds to ${applicableStage?.name || 'pre-GRAP'}; statutory restrictions depend on formal administrative notification by the Commission for Air Quality Management (CAQM). Ref: Direction No. 77 (F. No. A-11011/1/2021-CAQM, dated Oct 6, 2023; portal: https://caqm.nic.in). ${schedule.provisionalNotice}.`

  return {
    scheduleVersion: schedule.version,
    applicableStage,
    isStatutorilyActive,
    statutoryReference: schedule.statutoryReference,
    officialUrl: schedule.officialUrl,
    provisionalNotice: schedule.provisionalNotice,
    statutorySourceNotice,
    distinctionFromCpcb,
  }
}
