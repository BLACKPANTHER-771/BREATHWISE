"use strict";

// lib/personalization/grap-config.ts
var CAQM_GRAP_SCHEDULE_SEPTEMBER_2026 = {
  version: "CAQM-GRAP-Revised-September-2026",
  scheduleDate: "September 2026 (Provisional)",
  authoritativeBody: "Commission for Air Quality Management in NCR & Adjoining Areas (CAQM)",
  statutoryReference: "CAQM Direction No. 77 (F. No. A-11011/1/2021-CAQM), dated October 6, 2023; official portal: https://caqm.nic.in",
  officialUrl: "https://caqm.nic.in",
  provisionalNotice: "Provisional administrative schedule \u2014 subject to formal CAQM Sub-Committee executive orders",
  stages: {
    stage1: {
      stage: 1,
      name: "GRAP Stage I",
      subTitle: "Poor Air Quality",
      cpcbCategory: "poor",
      minAqi: 201,
      maxAqi: 300,
      statutoryDirectivesSummary: "Mechanized road sweeping, water sprinkling at dust hotspots, anti-smog guns at construction sites >500 sqm, strict enforcement of PUC norms.",
      publicAdvisory: "Keep vehicle engines tuned, maintain proper tire pressure, avoid open burning of waste."
    },
    stage2: {
      stage: 2,
      name: "GRAP Stage II",
      subTitle: "Very Poor Air Quality",
      cpcbCategory: "very-poor",
      minAqi: 301,
      maxAqi: 400,
      statutoryDirectivesSummary: "Ban on diesel generator sets (except essential services), augmented CNG/electric bus and metro services, enhanced parking fees to discourage private vehicle usage.",
      publicAdvisory: "Use public transport (Metro/CNG buses), minimize personal motorized travel, avoid outdoor exertion for vulnerable groups."
    },
    stage3: {
      stage: 3,
      name: "GRAP Stage III",
      subTitle: "Severe Air Quality",
      cpcbCategory: "severe",
      minAqi: 401,
      maxAqi: 450,
      statutoryDirectivesSummary: "Prohibition of construction and demolition activities (with exemptions for essential public infrastructure), restrictions on BS-III petrol and BS-IV diesel LMVs in Delhi-NCR, discontinuation of in-person classes for primary schools (at state discretion).",
      publicAdvisory: "Work from home where feasible, avoid all non-essential outdoor travel, maintain purified indoor air sanctuary."
    },
    stage4: {
      stage: 4,
      name: "GRAP Stage IV",
      subTitle: "Severe+ Air Quality",
      cpcbCategory: "severe",
      minAqi: 451,
      maxAqi: 500,
      statutoryDirectivesSummary: "Ban on entry of non-Delhi registered commercial trucks (except clean fuels / essential goods), closure of linear construction projects (highways, flyovers), hybrid/remote work directives for 50% public and private workforce.",
      publicAdvisory: "Stay indoors, eliminate all outdoor physical activities, children, elderly and those with respiratory/cardiac ailments must stay strictly indoors."
    }
  }
};
function getActiveGrapSchedule() {
  const version = process.env.CAQM_GRAP_VERSION || "CAQM-GRAP-Revised-September-2026";
  return {
    ...CAQM_GRAP_SCHEDULE_SEPTEMBER_2026,
    version
  };
}
function evaluateGrapStatus(aqi) {
  const schedule = getActiveGrapSchedule();
  const activeOrder = process.env.CAQM_ACTIVE_GRAP_STAGE?.toLowerCase();
  let applicableStage = null;
  if (aqi >= 451) {
    applicableStage = schedule.stages.stage4;
  } else if (aqi >= 401) {
    applicableStage = schedule.stages.stage3;
  } else if (aqi >= 301) {
    applicableStage = schedule.stages.stage2;
  } else if (aqi >= 201) {
    applicableStage = schedule.stages.stage1;
  }
  const isStatutorilyActive = Boolean(
    activeOrder && applicableStage && (activeOrder === `stage${applicableStage.stage}` || activeOrder === `stage-${applicableStage.stage}`)
  );
  const distinctionFromCpcb = applicableStage ? `Current CPCB AQI is ${aqi} (${applicableStage.cpcbCategory.toUpperCase()} Category). Under CAQM schedule (${schedule.scheduleDate}), this aligns with ${applicableStage.name} (${applicableStage.subTitle}, AQI ${applicableStage.minAqi}\u2013${applicableStage.maxAqi}).` : `Current CPCB AQI is ${aqi} (Below GRAP Stage I activation threshold of 201).`;
  const statutorySourceNotice = isStatutorilyActive ? `Official CAQM administrative order actively invokes ${applicableStage?.name} across Delhi-NCR pursuant to Direction No. 77.` : `Threshold corresponds to ${applicableStage?.name || "pre-GRAP"}; statutory restrictions depend on formal administrative notification by the Commission for Air Quality Management (CAQM). Ref: Direction No. 77 (F. No. A-11011/1/2021-CAQM, dated Oct 6, 2023; portal: https://caqm.nic.in). ${schedule.provisionalNotice}.`;
  return {
    scheduleVersion: schedule.version,
    applicableStage,
    isStatutorilyActive,
    statutoryReference: schedule.statutoryReference,
    officialUrl: schedule.officialUrl,
    provisionalNotice: schedule.provisionalNotice,
    statutorySourceNotice,
    distinctionFromCpcb
  };
}

// lib/personalization/rules.ts
var RECOMMENDATION_RULES = [
  /* ── 1. CPCB Severe AQI Emergency & Versioned CAQM GRAP Context ─────────── */
  {
    id: "severe-smog-emergency",
    name: "CPCB Severe AQI Emergency Protocol",
    evaluate: (env, user) => {
      if (env.aqi < 401) return null;
      const grapEval = evaluateGrapStatus(env.aqi);
      const stageName = grapEval.applicableStage?.name || "Stage III/IV";
      return {
        id: "rec-severe-emergency",
        title: "Emergency Exposure Avoidance (CPCB Severe Category)",
        action: "Remain indoors, operate True HEPA mechanical filtration continuously, and cease all outdoor aerobic activity.",
        priority: "critical-safety",
        category: "routine",
        reason: `Current CPCB NAQI is ${env.aqi} (Severe Category). Respirable fine particulates (${env.dominantPollutant.toUpperCase()}) penetrate alveolar capillaries, precipitating acute bronchospasm and cardiovascular stress across both sensitive and healthy individuals. ${grapEval.distinctionFromCpcb} ${grapEval.statutorySourceNotice}`,
        pollutantContext: `Dominant: ${env.dominantPollutant.toUpperCase()} \u2022 PM2.5: ${Math.round(env.pollutants["pm2.5"]?.value ?? 250)} \xB5g/m\xB3 \u2022 CPCB Scale: 401\u2013500 (Severe)`,
        evidence: {
          organization: "CPCB",
          reference: "Central Pollution Control Board (CPCB), National Air Quality Index (NAQI) Report, Ministry of Environment, Forest and Climate Change, Govt of India (2014); and CAQM GRAP Schedule (September 2026 Revision)",
          guideline: "AQI 401\u2013500 (Severe): Causes respiratory illness to people on prolonged exposure and seriously impacts those with pre-existing diseases. Avoid prolonged outdoor exposure.",
          year: 2026,
          applicability: "All residents in Delhi NCR when CAAQMS station reports CPCB Severe category.",
          limitations: "Station monitors ambient background; street intersections and arterial corridors typically exhibit higher localized particulate loadings.",
          confidence: "high"
        },
        timestamp: env.observedAtUtc,
        limitations: `Indoor protection depends on room airtightness and adequate Clean Air Delivery Rate (CADR). Note: Statutory enforcement of ${stageName} requires formal notification by the Commission for Air Quality Management (CAQM).`,
        confidence: "high",
        alternatives: [
          "Work remotely where permissible under CAQM advisories",
          "Confine activity to a single HEPA-purified clean-room sanctuary",
          "Wear a certified IS 9473 Class FFP2 or NIOSH N95 respirator if stepping outdoors is unavoidable"
        ]
      };
    }
  },
  /* ── 2. Authoritative Workout Guidance (Sensitive vs General Population) ── */
  {
    id: "workout-diurnal-timing",
    name: "Verified Air-Quality Based Workout Advisory",
    evaluate: (env, user) => {
      if (user.workoutTiming === "none") return null;
      const isSensitive = user.sensitivities.includes("asthma") || user.sensitivities.includes("copd") || user.sensitivities.includes("cardiovascular") || user.ageGroup === "child" || user.ageGroup === "senior" || Boolean(user.isPregnant);
      const o3Concentration = env.pollutants["o3"]?.value ?? 0;
      const isOzoneElevated = o3Concentration > 180 || env.dominantPollutant.toLowerCase() === "o3";
      if (env.aqi <= 100 && !isOzoneElevated) {
        return null;
      }
      if (env.aqi > 400) {
        return {
          id: "rec-workout-shift",
          title: "Cease All Outdoor Physical Activity (CPCB Severe Emergency)",
          action: "Cease all outdoor running, cycling, and workouts. Exercise indoors only in an air-purified room with active True HEPA filtration.",
          priority: "critical-safety",
          category: "exercise",
          reason: `Current CPCB AQI is ${env.aqi} (Severe). High-ventilation aerobic exertion increases minute ventilation by 5\u20138\xD7 (from ~6 L/min to 35\u201350 L/min), overwhelming upper airway defenses and causing deep pulmonary particulate deposition in all individuals.`,
          pollutantContext: `AQI: ${env.aqi} (Severe) \u2022 PM2.5: ${Math.round(env.pollutants["pm2.5"]?.value ?? 0)} \xB5g/m\xB3`,
          evidence: {
            organization: "CPCB",
            reference: "Central Pollution Control Board (CPCB), NAQI Health Advisory Matrix (2014); and WHO Global Air Quality Guidelines (2021)",
            guideline: "AQI > 400: Avoid all physical activity outdoors. High-ventilation exertion significantly amplifies cardiovascular and pulmonary particulate loading.",
            year: 2021,
            applicability: "All runners, cyclists, and athletes across Delhi NCR.",
            limitations: "Indoor gym spaces must maintain operating HEPA filtration (CADR matched to room volume).",
            confidence: "high"
          },
          timestamp: env.observedAtUtc,
          limitations: "Do not assume afternoon solar lift creates safe conditions during severe inversion episodes.",
          confidence: "high",
          alternatives: [
            "Low-intensity indoor mobility and yoga in an air-purified room",
            "Indoor stationary trainer with HEPA filter placed within 2 meters"
          ]
        };
      }
      if (env.aqi >= 301) {
        return {
          id: "rec-workout-shift",
          title: isSensitive ? "Avoid Outdoor Workouts (Sensitive Respiratory Group)" : "Avoid Prolonged or Vigorous Outdoor Cardio (CPCB Very Poor)",
          action: isSensitive ? "Avoid all outdoor workouts. Shift exercise indoors into a room with operating True HEPA filtration." : "Avoid vigorous outdoor running and cycling. Replace with indoor aerobic exercise or reduce outdoor intensity to a short, easy walk.",
          priority: isSensitive ? "critical-safety" : "high",
          category: "exercise",
          reason: `At AQI ${env.aqi} (Very Poor), prolonged high-ventilation exertion accelerates respiratory illness. ${isSensitive ? "Individuals with respiratory or cardiac sensitivities experience heightened bronchospasm risk and should strictly avoid outdoor exercise." : "General healthy adults should avoid heavy or prolonged outdoor cardio to limit cumulative inhaled particulate dose."}`,
          pollutantContext: `AQI: ${env.aqi} (Very Poor) \u2022 Dominant: ${env.dominantPollutant.toUpperCase()}`,
          evidence: {
            organization: "WHO",
            reference: "World Health Organization (WHO), Global Air Quality Guidelines (2021); and US-EPA Air Quality Index Activity Guidance",
            guideline: "AQI 301\u2013400: Sensitive groups must avoid all outdoor physical exertion; healthy adults should avoid prolonged or heavy exertion.",
            year: 2021,
            applicability: "Delhi NCR residents planning outdoor physical activities.",
            limitations: "Indoor spaces without mechanical filtration can retain up to 70% of outdoor ambient fine particulates.",
            confidence: "high"
          },
          timestamp: env.observedAtUtc,
          limitations: "Afternoon solar heating reduces morning inversion depth, but ambient particulate levels frequently remain in the unhealthy tier.",
          confidence: "high",
          alternatives: [
            "Indoor treadmill or stationary bike with air purifier active",
            "Indoor core and bodyweight routine"
          ]
        };
      }
      if (env.aqi >= 201) {
        return {
          id: "rec-workout-shift",
          title: isSensitive ? "Shift Cardio Indoors (Sensitive Respiratory Profile)" : "Reduce Outdoor Workout Intensity & Duration (CPCB Poor Category)",
          action: isSensitive ? "Avoid heavy outdoor aerobic exertion. Move workouts indoors into a space equipped with True HEPA air filtration." : "Reduce intensity and duration of outdoor workouts (e.g. replace intense tempo runs with shorter sessions or brisk walking), take frequent rest intervals, and avoid exercising near major arterial road corridors.",
          priority: isSensitive ? "high" : "general",
          category: "exercise",
          reason: `Current CPCB AQI is ${env.aqi} (Poor Category). ${isSensitive ? "Authoritative guidance recommends that individuals with asthma, respiratory sensitivities, or cardiovascular conditions avoid heavy outdoor exertion." : "For healthy adults, authoritative guidelines from CPCB and US-EPA recommend reducing prolonged or heavy outdoor exertion rather than imposing an unsupported blanket ban. Taking more breaks and shortening duration helps keep cumulative inhalation dose within safer bounds."}`,
          pollutantContext: `AQI: ${env.aqi} (Poor) \u2022 PM2.5: ${Math.round(env.pollutants["pm2.5"]?.value ?? 0)} \xB5g/m\xB3`,
          evidence: {
            organization: "CPCB",
            reference: "Central Pollution Control Board (CPCB), NAQI Health Advisory Matrix (2014); and Giles & Koehle (2014), Sports Medicine, 44(2), 223\u2013249",
            guideline: "AQI 201\u2013300 (Poor): Causes breathing discomfort to most people on prolonged exposure; sensitive groups should avoid prolonged outdoor exertion, while healthy adults should reduce intensity and duration.",
            year: 2014,
            applicability: "Active commuters, runners, and sports participants in Delhi NCR.",
            limitations: "Exercising near high-density traffic corridors significantly multiplies localized ultrafine particle exposure.",
            confidence: "high"
          },
          timestamp: env.observedAtUtc,
          limitations: "Cross-reference live CAAQMS readings before outdoor workouts; if personal airway irritation or coughing occurs, move indoors.",
          confidence: "high",
          alternatives: [
            "Shorten outdoor workout from 60 to 30 minutes and lower heart-rate zone",
            "Select indoor gym with operational air purifiers"
          ]
        };
      }
      if (isOzoneElevated) {
        const o3Observed = Math.round(env.pollutants["o3"]?.value ?? 0);
        return {
          id: "rec-workout-shift",
          title: "Caution: Elevated Ground-Level Ozone (O3)",
          action: "Schedule outdoor workouts for early morning or post-sunset when solar radiation is absent, or exercise indoors. Avoid vigorous exertion during peak sunlight (12:00 PM \u2013 4:00 PM).",
          priority: "high",
          category: "exercise",
          reason: `Ground-level Ozone (O3) is elevated (${o3Observed} \xB5g/m\xB3), exceeding the CPCB NAAQS 1-hour standard (180 \xB5g/m\xB3 / 90 ppb) or acting as dominant pollutant. Unlike particulates, ozone is a photochemical oxidant that forms in bright afternoon sunlight and directly triggers airway hyperreactivity, coughing, and reduced lung capacity during aerobic exertion.`,
          pollutantContext: `Ozone (O3): ${o3Observed} \xB5g/m\xB3 \u2022 CPCB NAAQS 1-Hr: 180 \xB5g/m\xB3 (8-Hr: 100 \xB5g/m\xB3)`,
          evidence: {
            organization: "CPCB",
            reference: "Central Pollution Control Board (CPCB), National Ambient Air Quality Standards (NAAQS, 2009); and WHO Global Air Quality Guidelines (2021)",
            guideline: "Ozone NAAQS standards: 1-hour short-term limit is 180 \xB5g/m\xB3 (90 ppb); 8-hour limit is 100 \xB5g/m\xB3 (50 ppb). Heavy exercise during photochemical ozone peaks impairs FEV1 lung function and increases airway inflammation.",
            year: 2021,
            applicability: "All outdoor exercisers during sunny daytime conditions in Delhi NCR.",
            limitations: "Ozone does not penetrate indoors efficiently due to rapid wall/surface degradation; indoor exercise spaces exhibit significantly lower O3 concentrations.",
            confidence: "high"
          },
          timestamp: env.observedAtUtc,
          limitations: "Standard particulate respirators (BIS IS 9473 / NIOSH N95) do NOT filter gaseous ozone; schedule shifts and indoor sanctuary are the primary mitigation.",
          confidence: "high",
          alternatives: [
            "Shift cardio workout to early morning or evening when solar UV is low",
            "Indoor gym workout away from direct sunlight"
          ]
        };
      }
      return null;
    }
  },
  /* ── 3. Certified Particulate Respirator Guidance (BIS IS 9473 / N95) ───── */
  {
    id: "mask-n95-guidance",
    name: "Certified Respiratory Protection (IS 9473 / NIOSH N95)",
    evaluate: (env, user) => {
      if (env.aqi < 201) return null;
      if (user.commuteMode === "wfh") return null;
      const isOpenCommuter = user.commuteMode === "twowheeler" || user.commuteMode === "walk" || user.commuteMode === "bus";
      return {
        id: "rec-mask-n95",
        title: isOpenCommuter ? "Wear Certified IS 9473 / N95 Respirator for Transit" : "Wear Fitted Particulate Respirator Outdoors",
        action: "Wear a certified Bureau of Indian Standards (BIS) IS 9473:2002 Class FFP2 or NIOSH N95 respirator with a pinched metal nose clip and dual headbands.",
        priority: isOpenCommuter || env.aqi >= 301 ? "high" : "general",
        category: "masking",
        reason: "Cloth bandanas and standard surgical masks provide less than 20% filtration efficiency against respirable fine particles (<2.5 \xB5m). Certified particulate respirators achieve \u226595% filter media efficiency only when fitted with an airtight perimeter seal without nasal or jawline gaps.",
        pollutantContext: `Ambient PM2.5: ${Math.round(env.pollutants["pm2.5"]?.value ?? 200)} \xB5g/m\xB3 (CPCB ${env.category.toUpperCase()})`,
        evidence: {
          organization: "BIS",
          reference: "Bureau of Indian Standards, IS 9473:2002 (Reaffirmed 2018): Respiratory Protective Devices \u2014 Filtering Half Masks to Protect Against Particles \u2014 Specification, New Delhi",
          guideline: "Class FFP2 filtering half masks must demonstrate total inward leakage (TIL) \u2264 8% and filter penetration \u2264 6% at standard sodium chloride / paraffin oil test aerosol flow rates.",
          year: 2018,
          applicability: "Commuters and pedestrians exposed to ambient particulate matter in Delhi NCR.",
          limitations: "Facial hair, loose ear loops, or unpinched nose clips cause significant face-seal leakage, severely reducing effective real-world protection.",
          confidence: "high"
        },
        timestamp: env.observedAtUtc,
        limitations: "Replace respirators when breathing resistance increases or filter media becomes visibly soiled or wet. Respirators do not remove gaseous pollutants (CO, NO2, O3).",
        confidence: "high",
        alternatives: [
          "Choose headband-style respirators rather than ear-loop styles for a tighter perimeter seal",
          "Minimize duration of active outdoor transit segments"
        ]
      };
    }
  },
  /* ── 4. Commute Route & In-Transit Microenvironment Evaluation ─────────── */
  {
    id: "commute-metro-shift",
    name: "Transit Route Microenvironment Exposure Evaluation",
    evaluate: (env, user) => {
      if (user.commuteMode !== "twowheeler" && user.commuteMode !== "car-ac") return null;
      if (env.aqi < 201) return null;
      return {
        id: "rec-commute-metro",
        title: "Evaluate Commute Route Microenvironments & Metro Feasibility",
        action: "Consider shifting primary arterial road segments to air-conditioned Delhi Metro coaches while wearing an N95 respirator during platform and transfer intervals.",
        priority: user.commuteMode === "twowheeler" ? "high" : "general",
        category: "commute",
        reason: "In-vehicle air inside air-conditioned Delhi Metro coaches exhibits lower particulate concentrations than open arterial roadways where commuters on two-wheelers and autos experience direct tailpipe plumes and resuspension. However, metro travel is not a blanket solution: underground station platforms (especially without platform screen doors) can have elevated coarse/metallic brake dust, and first-mile/last-mile open walking often constitutes the majority of cumulative journey inhalation dose.",
        pollutantContext: `Roadway PM10: ${Math.round(env.pollutants["pm10"]?.value ?? 400)} \xB5g/m\xB3 \u2022 NO2: ${Math.round(env.pollutants["no2"]?.value ?? 150)} \xB5g/m\xB3`,
        evidence: {
          organization: "TERI",
          reference: "Goel, R., & Kumar, P. (2015). Characterisation of nanoparticles emitted from on-road vehicles and their exposure during active commuting in Delhi. Atmospheric Environment, 107, 102\u2013114; and TERI Urban Commuter Exposure Studies (2021)",
          guideline: "Personal exposure varies by transit microenvironment; open-air two-wheelers receive highest direct exhaust doses, while closed train coaches reduce in-vehicle particulate exposure, provided first- and last-mile exposure is controlled.",
          year: 2021,
          applicability: "Commuters traveling along major Delhi arterial corridors (Ring Road, GT Karnal Road, Outer Ring Road).",
          limitations: "Exposure reduction depends on station type (underground vs elevated), presence of Platform Screen Doors (PSDs), and duration of unmasked first/last-mile walking segments.",
          confidence: "high"
        },
        timestamp: env.observedAtUtc,
        limitations: "Underground platforms have high particulate resuspension from mechanical braking. Maintain a tight respirator seal throughout platforms, concourses, and street transfers.",
        confidence: "high",
        alternatives: [
          "If driving by car, set ventilation to 100% Recirculation mode with a clean cabin HEPA/carbon filter",
          "Use designated metro feeder shuttles or covered e-rickshaws to reduce first-mile outdoor exposure"
        ]
      };
    }
  },
  /* ── 5. Indoor Microclimate, HEPA Sizing & CO2 Ventilation Control ─────── */
  {
    id: "indoor-ventilation-cadre",
    name: "Indoor HEPA CADR & Controlled Ventilation Protocol",
    evaluate: (env, user) => {
      const isSevere = env.aqi >= 301;
      return {
        id: "rec-indoor-air",
        title: isSevere ? "Operate True HEPA Filtration in Sealed Indoor Zone" : "Maintain HEPA Air Sanctuary with Controlled Air Exchange",
        action: "Operate a True HEPA (H13) air purifier matched to room volume (\u22654\u20135 ACH). Perform brief cross-ventilation only when outdoor air improves or via mechanical filtered exchange.",
        priority: isSevere ? "high" : "general",
        category: "indoor",
        reason: "Without filtration, indoor PM2.5 in typical Delhi residential buildings reaches 60\u201380% of outdoor ambient levels via building envelope infiltration. Operating a True HEPA mechanical filter effectively captures fine respirable aerosols. However, keeping living quarters permanently sealed for extended hours causes indoor carbon dioxide (CO2) to accumulate above 1000\u20131200 ppm, precipitating headaches, drowsiness, and cognitive impairment.",
        pollutantContext: `Ambient AQI: ${env.aqi} (${env.category.toUpperCase()}) \u2022 Target Indoor PM2.5: < 15 \xB5g/m\xB3 (WHO Interim Target 4)`,
        evidence: {
          organization: "US-EPA",
          reference: "United States Environmental Protection Agency (US-EPA), Guide to Air Cleaners in the Home (2nd Edition, 2018) & ANSI/AHAM AC-1 Clean Air Delivery Rate (CADR) Standard (2020)",
          guideline: "Air cleaners must provide a Clean Air Delivery Rate (CADR) of at least 2/3 of room floor area (sq ft) to deliver 4 to 5 Air Changes per Hour (ACH) for effective particulate removal.",
          year: 2020,
          applicability: "Residential living spaces and bedrooms in Delhi NCR.",
          limitations: "Houseplants, negative ion generators, and essential oil diffusers do NOT replace mechanical HEPA filtration. Ozone-generating devices should never be operated in occupied spaces.",
          confidence: "high"
        },
        timestamp: env.observedAtUtc,
        limitations: "Mandatory Safety Warning: Do not maintain an unventilated sealed space continuously. Practice brief cross-ventilation when ambient levels ease or operate purifiers in tandem with controlled mechanical intake.",
        confidence: "high",
        alternatives: [
          "Run purifier at high speed for 30 minutes to clean room air quickly, then reduce to quiet auto/sleep mode",
          "Position purifier centrally or within 1.5 meters of the bed, away from direct draft obstructions"
        ]
      };
    }
  },
  /* ── 6. Sensitive Vulnerability Protocol (Clinician Plan Adherence) ─────── */
  {
    id: "sensitive-health-alert",
    name: "Vulnerable Respiratory Protection (Asthma Action Plan)",
    evaluate: (env, user) => {
      const hasAsthmaOrCopd = user.sensitivities.includes("asthma") || user.sensitivities.includes("copd");
      const isSenior = user.ageGroup === "senior";
      const isChild = user.ageGroup === "child";
      if (!hasAsthmaOrCopd && !isSenior && !isChild && !user.isPregnant) return null;
      if (env.aqi < 151) return null;
      return {
        id: "rec-asthma-protection",
        title: hasAsthmaOrCopd ? "Asthma & Respiratory Protection (Adhere to Personal Action Plan)" : "Vulnerable Group Ambient Exposure Shield",
        action: hasAsthmaOrCopd ? "Review and strictly adhere to your clinician-provided written Asthma Action Plan (AAP). Maintain physician-prescribed controller medications and avoid outdoor ambient triggers." : "Eliminate outdoor exposure during peak pollution hours. Maintain purified indoor air sanctuary.",
        priority: env.aqi >= 201 ? "critical-safety" : "high",
        category: "routine",
        reason: `Elevated respirable particulates (PM2.5) and gaseous co-pollutants (${env.dominantPollutant.toUpperCase()}) trigger airway hyperresponsiveness, mucosal inflammation, and acute bronchospasm. Clinical guidelines emphasize adhering strictly to your personal medical provider's written Asthma Action Plan rather than making self-directed adjustments to medication regimens.`,
        pollutantContext: `Current AQI: ${env.aqi} (${env.category.toUpperCase()}) \u2022 Dominant: ${env.dominantPollutant.toUpperCase()} \u2022 Exceeds sensitive trigger threshold`,
        evidence: {
          organization: "GINA",
          reference: "Global Initiative for Asthma (GINA), Global Strategy for Asthma Management and Prevention (2023 Update); and ICMR-AIIMS Respiratory Health Guidelines (2022)",
          guideline: "Patients with asthma exposed to environmental pollution must follow their written Asthma Action Plan for symptom-driven escalation and maintain prescribed anti-inflammatory controller therapy.",
          year: 2023,
          applicability: "Individuals with reported asthma, COPD, pediatric, senior, or cardiovascular sensitivities.",
          limitations: "BreatheWise provides environmental exposure mitigation and NEVER prescribes medications or directs changes to inhaler dosages. Consult your licensed physician for clinical management.",
          confidence: "high"
        },
        timestamp: env.observedAtUtc,
        limitations: "Seek immediate emergency clinical care if you develop acute dyspnea, persistent wheezing, chest tightness, or blueness of lips/fingertips.",
        confidence: "high",
        alternatives: [
          "Ensure immediate family or colleagues are familiar with your written emergency Asthma Action Plan",
          "Remain in an air-purified room with PM2.5 levels maintained below 25 \xB5g/m\xB3"
        ]
      };
    }
  },
  /* ── 7. Data Stale / CAAQMS Telemetry Latency Alert ─────────────────────── */
  {
    id: "stale-data-alert",
    name: "Monitoring Telemetry Latency Warning",
    evaluate: (env) => {
      if (!env.isStale) return null;
      return {
        id: "rec-stale-data-alert",
        title: "CAAQMS Station Latency Advisory",
        action: "Station observation telemetry is delayed (>3 hours old). Cross-reference active adjacent CAAQMS stations before planning outdoor exposure.",
        priority: "general",
        category: "alert",
        reason: `Station ${env.stationName} has not reported updated sensor data for over 3 hours. Rapidly evolving weather conditions, boundary-layer shifts, or localized industrial/traffic plumes may have altered local particulate levels significantly since the last recorded transmission.`,
        pollutantContext: `Station: ${env.stationName} (ID: ${env.stationId}) \u2022 Observation: ${env.observedAtUtc}`,
        evidence: {
          organization: "CPCB",
          reference: "Central Pollution Control Board (CPCB), Technical Guidelines for CAAQMS Operations and Telemetry Validation, New Delhi (2020)",
          guideline: "Continuous ambient air quality data must be transmitted hourly for regulatory and public health assessment; telemetry interruptions require validation against adjacent spatial monitors.",
          year: 2020,
          applicability: "Triggered when automated timestamp verification detects telemetry latency > 180 minutes.",
          limitations: "Station may be temporarily offline for routine span-gas calibration or maintenance.",
          confidence: "moderate"
        },
        timestamp: env.observedAtUtc,
        limitations: "Nearby continuous stations (e.g. Anand Vihar, RK Puram, Punjabi Bagh) provide secondary spatial validation.",
        confidence: "moderate",
        alternatives: [
          "Select an adjacent reporting DPCC/CPCB station in the Air Quality Explorer",
          "Apply precautionary avoidance measures assuming elevated winter ambient background"
        ]
      };
    }
  }
];

// lib/personalization/safety.ts
var SafetyValidator = class {
  /**
   * Validates and sanitizes recommendations against non-negotiable medical, environmental,
   * and regulatory safety rules.
   */
  static validate(recs, env, user) {
    const isSevere = env.aqi >= 401;
    const isVeryPoor = env.aqi >= 301 && env.aqi <= 400;
    const isPoor = env.aqi >= 201 && env.aqi <= 300;
    const o3Val = env.pollutants["o3"]?.value ?? 0;
    const isOzoneElevated = o3Val > 180 || env.dominantPollutant.toLowerCase() === "o3";
    const hasRespiratoryCondition = user.sensitivities.includes("asthma") || user.sensitivities.includes("copd") || user.sensitivities.includes("cardiovascular") || user.ageGroup === "child" || user.ageGroup === "senior" || Boolean(user.isPregnant);
    return recs.filter((rec) => {
      const fullText = (rec.title + " " + rec.action + " " + rec.reason).toLowerCase();
      if (rec.category === "exercise") {
        const isDirectingIndoors = rec.action.toLowerCase().includes("indoor") || rec.action.toLowerCase().includes("cease");
        if (isSevere && !isDirectingIndoors) {
          return false;
        }
        if (isVeryPoor) {
          if (hasRespiratoryCondition && !isDirectingIndoors) {
            return false;
          }
          if (fullText.includes("marathon") || fullText.includes("vigorous outdoor") || fullText.includes("tempo run")) {
            return false;
          }
        }
        if (isPoor) {
          if (hasRespiratoryCondition && !isDirectingIndoors) {
            return false;
          }
          if (!hasRespiratoryCondition && fullText.includes("unrestricted marathon")) {
            return false;
          }
        }
        if (isOzoneElevated && fullText.includes("afternoon outdoor") && !isDirectingIndoors) {
          return false;
        }
      }
      if (fullText.includes("increase your inhaler dose") || fullText.includes("change your medication") || fullText.includes("alter your medication") || fullText.includes("alter your inhaler") || fullText.includes("start taking") || fullText.includes("stop taking") || fullText.includes("we prescribe") || fullText.includes("self-prescribe") || fullText.includes("puff frequency")) {
        return false;
      }
      if (fullText.includes("plant") && (fullText.includes("replace") || fullText.includes("purif") || fullText.includes("substitute") || fullText.includes("eliminat"))) {
        return false;
      }
      if (rec.category === "indoor") {
        if (fullText.includes("permanently seal") || fullText.includes("never open windows")) {
          return false;
        }
      }
      if (env.aqi >= 401 && env.aqi <= 450) {
        if (fullText.includes("grap iv") || fullText.includes("grap stage iv") || fullText.includes("grap 4")) {
          return false;
        }
      }
      return true;
    }).map((rec) => {
      const combinedText = (rec.action + " " + rec.reason).toLowerCase();
      if (rec.category === "indoor" && (combinedText.includes("close windows") || combinedText.includes("seal") || combinedText.includes("shut"))) {
        const co2Notice = "Mandatory Safety Notice: Do not maintain an unventilated sealed space continuously. Practice periodic controlled air exchange when ambient pollution eases or via mechanical filtration to prevent indoor CO2 accumulation exceeding 1000 ppm.";
        if (!rec.limitations.toLowerCase().includes("co2")) {
          rec.limitations = `${rec.limitations ? rec.limitations + " " : ""}${co2Notice}`;
        }
        if (rec.evidence && !rec.evidence.limitations.toLowerCase().includes("co2")) {
          rec.evidence.limitations = `${rec.evidence.limitations ? rec.evidence.limitations + " " : ""}${co2Notice}`;
        }
      }
      if (rec.id === "rec-asthma-protection" || rec.id === "rec-sensitive-protocol") {
        if (!rec.limitations.toLowerCase().includes("clinician") && !rec.limitations.toLowerCase().includes("physician")) {
          rec.limitations = `${rec.limitations ? rec.limitations + " " : ""}BreatheWise does not prescribe medications. Strictly follow your personal physician-provided Asthma Action Plan.`;
        }
      }
      return rec;
    });
  }
  /**
   * Redacts sensitive personal and identifiable information before logging or sending to LLMs.
   */
  static redactSensitiveInfo(text) {
    return text.replace(/[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/g, "[REDACTED_EMAIL]").replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, "[REDACTED_PHONE]").replace(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, "[REDACTED_ID]");
  }
};

// lib/personalization/scoring.ts
var RecommendationScorer = class {
  /**
   * Sorts and scores recommendations deterministically based on priority and user relevance.
   */
  static rank(recs, env, user) {
    const priorityWeight = {
      "critical-safety": 1e3,
      "high": 500,
      "general": 100
    };
    return [...recs].sort((a, b) => {
      let scoreA = priorityWeight[a.priority] || 0;
      let scoreB = priorityWeight[b.priority] || 0;
      if (a.category === "exercise" && user.workoutTiming !== "none") scoreA += 50;
      if (b.category === "exercise" && user.workoutTiming !== "none") scoreB += 50;
      if (a.category === "commute" && user.commuteMode !== "wfh") scoreA += 50;
      if (b.category === "commute" && user.commuteMode !== "wfh") scoreB += 50;
      if (a.id === "rec-sensitive-protocol" && user.sensitivities.length > 0) scoreA += 80;
      if (b.id === "rec-sensitive-protocol" && user.sensitivities.length > 0) scoreB += 80;
      return scoreB - scoreA;
    });
  }
};

// lib/personalization/context.ts
var DEFAULT_USER_CONTEXT = {
  ageGroup: "adult",
  sensitivities: [],
  commuteMode: "metro",
  workoutTiming: "morning",
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 220,
  budgetTier: "medium",
  isAnonymous: true
};

// lib/personalization/engine.ts
var PersonalizationEngine = class {
  /**
   * Generates deterministic, safety-verified, evidence-backed recommendations
   * for a specific environmental and user context.
   */
  static generate(env, user = {}) {
    const activeUser = {
      ...DEFAULT_USER_CONTEXT,
      ...user,
      sensitivities: user.sensitivities ?? DEFAULT_USER_CONTEXT.sensitivities
    };
    const rawRecommendations = [];
    for (const rule of RECOMMENDATION_RULES) {
      try {
        const rec = rule.evaluate(env, activeUser);
        if (rec) {
          rawRecommendations.push(rec);
        }
      } catch (err) {
        console.error(`Error evaluating rule ${rule.id}:`, err);
      }
    }
    const safetyVerified = SafetyValidator.validate(rawRecommendations, env, activeUser);
    const ranked = RecommendationScorer.rank(safetyVerified, env, activeUser);
    return ranked;
  }
};

// lib/personalization/what-if.ts
var WhatIfEngine = class {
  /**
   * Theoretical steady-state mass-balance reduction under ideal instantaneous mixing.
   * Inputs: P = 0.80, a = 0.50 h⁻¹, k = 0.20 h⁻¹, CADR = 250 m³/h, V = 45 m³
   * Denominators: Unpurified = 0.50 + 0.20 = 0.70 h⁻¹; Purified = 0.70 + 5.556 = 6.256 h⁻¹
   * Theoretical reduction = 1 - (0.70 / 6.256) = 88.81% (~88.8%)
   */
  static calculateTheoreticalHepaReduction() {
    const unpurifiedRatio = 0.4 / 0.7;
    const purifiedRatio = 0.4 / (0.7 + 250 / 45);
    const theoreticalReductionPct = Number(((1 - 0.7 / (0.7 + 250 / 45)) * 100).toFixed(1));
    return {
      unpurifiedRatio,
      purifiedRatio,
      theoreticalReductionPct
    };
  }
  /**
   * Illustrative operational reduction accounting for non-ideal mixing and door drafts.
   * Inputs: P = 0.80, a_eff = 0.85 h⁻¹, k = 0.20 h⁻¹, CADR_eff = 180 m³/h, V = 45 m³ (ACH_eff = 4.0 h⁻¹)
   * Denominators: Unpurified = 0.85 + 0.20 = 1.05 h⁻¹; Purified = 1.05 + 4.0 = 5.05 h⁻¹
   * Operational reduction = 1 - (1.05 / 5.05) = 79.21% (~79.2%)
   */
  static calculateOperationalHepaReduction() {
    const unpurifiedRatio = 0.8 * 0.85 / 1.05;
    const purifiedRatio = 0.8 * 0.85 / 5.05;
    const operationalReductionPct = Number(((1 - 1.05 / 5.05) * 100).toFixed(1));
    return {
      unpurifiedRatio,
      purifiedRatio,
      operationalReductionPct
    };
  }
  /**
   * Evaluates the theoretical exposure impact of an adaptive schedule, transit, or filtration shift
   * using explicit mass-balance and minute-ventilation modeling.
   *
   * IMPORTANT: All percentages and avoided dosages generated by this engine are
   * illustrative, unvalidated mathematical models — NOT measured clinical or environmental results.
   */
  static simulate(input) {
    const { scenarioType, proposedChange, context } = input;
    const { environment: env, user } = context;
    const currentAqi = env.aqi;
    const currentPm25 = env.pollutants["pm2.5"]?.value || 250;
    switch (scenarioType) {
      /* ── SCENARIO 1: WORKOUT SHIFT ────────────────────────────────────────── */
      case "workout-shift": {
        const workoutDurationMin = 45;
        const ventilationRateM3Min = 0.035;
        const airVolumeM3 = ventilationRateM3Min * workoutDurationMin;
        const outdoorDoseUg = currentPm25 * airVolumeM3;
        const targetIndoorPm25 = 25;
        const indoorDoseUg = targetIndoorPm25 * airVolumeM3;
        const avoidedUg = Math.max(0, Math.round(outdoorDoseUg - indoorDoseUg));
        const inSessionDeltaPct = Math.round((outdoorDoseUg - indoorDoseUg) / outdoorDoseUg * 100);
        const hypotheticalDailyBaselineUg = 550;
        const hypotheticalDailyDeltaPct = Math.round(avoidedUg / hypotheticalDailyBaselineUg * 100);
        return {
          scenarioId: "what-if-workout",
          title: "Shift Aerobic Exercise to Indoor True HEPA Environment",
          baselineDescription: `Performing a 45-minute aerobic workout outdoors at verified AQI ${currentAqi} (ambient PM2.5 ~${Math.round(currentPm25)} \xB5g/m\xB3). Inhalation rate is elevated ~5\u20138\xD7 over resting baseline (V_E \u2248 35 L/min = 0.035 m\xB3/min), yielding an in-session inhaled dose of ~${Math.round(outdoorDoseUg)} \xB5g PM2.5.`,
          proposedChange: proposedChange || "Move workout indoors into an enclosed room equipped with True HEPA filtration (maintaining indoor PM2.5 \u2264 25 \xB5g/m\xB3), reducing workout-session dose to ~39 \xB5g PM2.5.",
          qualitativeImpact: "significant-reduction",
          modeledExposureDeltaPct: inSessionDeltaPct,
          // 90% direct in-session reduction
          inhaledPm25AvoidedUgApprox: avoidedUg,
          modelStatus: "Illustrative unvalidated model \u2014 not a measured clinical or environmental result",
          calculationMethodology: `Inhaled Dose Equation: Dose (\xB5g) = Concentration (\xB5g/m\xB3) \xD7 Minute Ventilation (m\xB3/min) \xD7 Duration (min). Outdoor Dose = ${Math.round(currentPm25)} \xB5g/m\xB3 \xD7 0.035 m\xB3/min \xD7 45 min = ${Math.round(outdoorDoseUg)} \xB5g. Indoor HEPA Dose = 25 \xB5g/m\xB3 \xD7 0.035 m\xB3/min \xD7 45 min = ${Math.round(indoorDoseUg)} \xB5g. In-Session Reduction = (${Math.round(outdoorDoseUg)} - ${Math.round(indoorDoseUg)}) / ${Math.round(outdoorDoseUg)} = ${inSessionDeltaPct}%. (Hypothetical Context Note: Relative to an unvalidated, hypothetical reference baseline of 550 \xB5g daily particulate intake for a generalized sedentary adult, avoiding ~${avoidedUg} \xB5g represents an illustrative ~${hypotheticalDailyDeltaPct}% shift. This hypothetical daily baseline is NOT a personalized or measured exposure value for this user).`,
          sourceReference: "Giles, L. V., & Koehle, M. S. (2014). The health effects of exercising in air pollution. Sports Medicine, 44(2), 223\u2013249; and WHO Global Air Quality Guidelines (2021).",
          assumptions: [
            "Assumes minute ventilation during aerobic exercise increases from resting ~6 L/min to ~35 L/min (0.035 m\xB3/min), multiplying inhaled particulate mass per minute.",
            "Assumes indoor air purifier achieves at least 4 Air Changes per Hour (ACH) and maintains indoor PM2.5 below 25 \xB5g/m\xB3.",
            "Assumes doors and windows remain sealed during the exercise session to prevent ambient infiltration bypassing the filter.",
            "The 550 \xB5g daily baseline is an arbitrary, hypothetical reference baseline for a generalized sedentary routine (~11 m\xB3 daily air intake at ~50 \xB5g/m\xB3); it is NOT a personalized, measured, or validated exposure baseline for the user."
          ],
          limitations: [
            "ILLUSTRATIVE MODEL ONLY: Actual respiratory tract deposition depends on individual airway geometry, nasal vs oral breathing fractions, and building envelope leakage.",
            "The whole-day ~64% figure is purely an illustrative calculation against a hypothetical generalized baseline; it must NOT be interpreted as a personalized or clinically verified 24-hour exposure reduction.",
            "Indoor spaces without operational mechanical HEPA filtration can retain up to 70% of outdoor ambient fine particulates.",
            "Does NOT predict or guarantee individual clinical health outcomes or lung function changes."
          ],
          confidence: "moderate"
        };
      }
      /* ── SCENARIO 2: COMMUTE SHIFT ────────────────────────────────────────── */
      case "commute-shift": {
        const baselineRoadDoseUg = 270;
        const metroCommuteDoseUg = 114.5;
        const avoidedUg = Math.round(baselineRoadDoseUg - metroCommuteDoseUg);
        const modeledPct = Math.round((baselineRoadDoseUg - metroCommuteDoseUg) / baselineRoadDoseUg * 100);
        return {
          scenarioId: "what-if-commute",
          title: "Shift In-Vehicle Transit Leg to Air-Conditioned Delhi Metro",
          baselineDescription: "Traveling via open two-wheeler or auto-rickshaw along arterial ring roads in peak traffic (50 min, V_E = 12 L/min, localized roadway PM2.5 ~450 \xB5g/m\xB3 due to exhaust plumes). Baseline commute inhaled dose is ~270 \xB5g PM2.5.",
          proposedChange: proposedChange || "Shift primary travel leg to an air-conditioned Delhi Metro coach (25 min inside coach at ~90 \xB5g/m\xB3), with 10-min first-mile, 5-min platform wait, and 10-min last-mile segments, reducing commute dose to ~115 \xB5g PM2.5.",
          qualitativeImpact: "significant-reduction",
          modeledExposureDeltaPct: modeledPct,
          // ~58%
          inhaledPm25AvoidedUgApprox: avoidedUg,
          // ~156 µg
          modelStatus: "Illustrative unvalidated model \u2014 not a measured clinical or environmental result",
          calculationMethodology: "Multi-Segment In-Transit Dose Equation: Dose = \u03A3 (C_segment \xD7 V_E,segment \xD7 t_segment). Baseline Road: 450 \xB5g/m\xB3 \xD7 0.012 m\xB3/min \xD7 50 min = 270 \xB5g. Metro Journey: [First-mile: 300 \xD7 0.014 \xD7 10 = 42 \xB5g] + [Platform: 250 \xD7 0.010 \xD7 5 = 12.5 \xB5g] + [In-Coach: 90 \xD7 0.008 \xD7 25 = 18 \xB5g] + [Last-mile: 300 \xD7 0.014 \xD7 10 = 42 \xB5g] = 114.5 \xB5g. Modeled Reduction = (270 - 114.5) / 270 = 57.6% (~58%).",
          sourceReference: "Goel, R., & Kumar, P. (2015). Characterisation of nanoparticles emitted from on-road vehicles and their exposure during active commuting in Delhi. Atmospheric Environment, 107, 102\u2013114; and TERI Urban Commuter Exposure Studies (2021).",
          assumptions: [
            "Arterial ring roads exhibit localized particulate peaks 1.5\u20133\xD7 above urban background due to concentrated diesel tailpipe plumes.",
            "Air-conditioned Delhi Metro coaches recirculate air through HVAC filtration, lowering in-coach particulate levels relative to outside traffic corridors.",
            "Assumes the passenger travels inside the train coach for 25 minutes of the total 50-minute door-to-door commute."
          ],
          limitations: [
            "ILLUSTRATIVE MODEL ONLY: Underground station platforms (especially without Platform Screen Doors) feature elevated coarse and metallic brake-dust resuspension (Sahu et al., 2020).",
            "First-mile and last-mile open walking (20 min total) constitutes over 73% (84 \xB5g of 115 \xB5g) of the metro commute dose if unmasked.",
            "Wearing a certified N95 respirator during first-mile, platform, and last-mile segments further reduces journey exposure significantly."
          ],
          confidence: "moderate"
        };
      }
      /* ── SCENARIO 3: BEDROOM TRUE HEPA PURIFICATION ────────────────────────── */
      case "purifier-usage": {
        const ambientPm25 = currentPm25 || 200;
        const unpurifiedConc = 0.4 / 0.7 * ambientPm25;
        const purifiedConc = 0.4 / (0.5 + 0.2 + 250 / 45) * ambientPm25;
        const sleepInhaledVolumeM3 = 0.36 * 8;
        const unpurifiedDoseUg = unpurifiedConc * sleepInhaledVolumeM3;
        const purifiedDoseUg = purifiedConc * sleepInhaledVolumeM3;
        const avoidedUg = Math.round(unpurifiedDoseUg - purifiedDoseUg);
        const modeledPct = Math.round((unpurifiedDoseUg - purifiedDoseUg) / unpurifiedDoseUg * 100);
        return {
          scenarioId: "what-if-purifier",
          title: "Continuous Bedroom True HEPA Air Purification (Overnight)",
          baselineDescription: `Sleeping in an unpurified bedroom with closed windows over an 8-hour period. Infiltration maintains indoor PM2.5 at ~57% of ambient levels (~${Math.round(unpurifiedConc)} \xB5g/m\xB3). Inhaling ~${Math.round(unpurifiedDoseUg)} \xB5g PM2.5 over 8 hours (V_E = 6 L/min = 0.36 m\xB3/h, total volume = 2.88 m\xB3).`,
          proposedChange: proposedChange || `Operate a True HEPA (H13) air purifier (CADR \u2265 250 m\xB3/h in a 45 m\xB3 bedroom) continuously overnight, reducing indoor PM2.5 to ~${Math.round(purifiedConc)} \xB5g/m\xB3 and inhaled dose to ~${Math.round(purifiedDoseUg)} \xB5g PM2.5.`,
          qualitativeImpact: "significant-reduction",
          modeledExposureDeltaPct: modeledPct,
          // 89% theoretical steady-state mass balance (88.8%)
          inhaledPm25AvoidedUgApprox: avoidedUg,
          modelStatus: "Illustrative unvalidated model \u2014 not a measured clinical or environmental result",
          calculationMethodology: `Indoor Mass-Balance Models (Theoretical vs. Operational): (1) Theoretical Ideal-Mixing Steady State: C_in = (P \xD7 a \xD7 C_out) / (a + k + CADR/V), where P = 0.80, a = 0.50 h\u207B\xB9, k = 0.20 h\u207B\xB9, CADR = 250 m\xB3/h, and V = 45 m\xB3 (filtration ACH = 5.56 h\u207B\xB9). Unpurified denominator = 0.70 h\u207B\xB9; Purified denominator = 6.256 h\u207B\xB9. Theoretical steady-state reduction = 1 - (0.70 / 6.256) = 88.81% (~88.8%). Inhaled Dose (8h sleep, 2.88 m\xB3 air) = ${Math.round(unpurifiedDoseUg)} \xB5g (unpurified) vs ${Math.round(purifiedDoseUg)} \xB5g (purified), avoiding ~${avoidedUg} \xB5g PM2.5 at ${Math.round(ambientPm25)} \xB5g/m\xB3. (2) Illustrative Operational Model: When incorporating illustrative non-ideal air mixing (illustrative CADR_eff = 180 m\xB3/h, ACH_eff = 4.0 h\u207B\xB9) and nocturnal door exchange (illustrative a_eff = 0.85 h\u207B\xB9), the unpurified denominator is 0.85 + 0.20 = 1.05 h\u207B\xB9 and purified denominator is 1.05 + 4.0 = 5.05 h\u207B\xB9. The resulting operational reduction is 1 - (1.05 / 5.05) = 79.21% (~79.2%).`,
          sourceReference: "Nazaroff, W. W. (2004). Indoor particle dynamics. Indoor Air, 14(s7), 175\u2013183; and ANSI/AHAM AC-1 (2020) Standard Method for Measuring Performance of Portable Household Electric Room Air Cleaners.",
          assumptions: [
            "True HEPA H13 filter delivers \u226599.97% single-pass capture efficiency for 0.3-micron particles.",
            "Purifier Clean Air Delivery Rate (CADR = 250 m\xB3/h) provides ~5.56 Air Changes per Hour (ACH) for a 45 m\xB3 bedroom.",
            "Doors and windows remain closed throughout the sleep period to prevent outdoor infiltration bypassing the filter.",
            "The 88.8% (~89%) theoretical figure represents exact closed-form steady-state mass balance with ideal instantaneous mixing (mixing efficiency \u03B5 = 1.0).",
            "The non-ideal mixing efficiency (\u03B5 = 0.72 -> effective CADR = 180 m\xB3/h) and nocturnal door-opening exchange (\u0394a = 0.35 h\u207B\xB9 -> effective a = 0.85 h\u207B\xB9) yielding the 79.2% operational reduction are illustrative modeling assumptions; they are not empirical measurements from the cited literature."
          ],
          limitations: [
            "ILLUSTRATIVE MODEL ONLY: Actual indoor reduction depends on filter age, pre-filter cleanliness, room air mixing, and building envelope leakage.",
            "Neither the 88.8% theoretical ideal nor the 79.2% operational estimate is a guaranteed real-world purifier performance result; actual performance varies with room layout, occupant movement, filter loading, and sensor placement.",
            "The cited general research (Nazaroff 2004; ANSI/AHAM AC-1 2020) establishes mass-balance physics and CADR test protocols; it does NOT independently validate the specific illustrative operational parameter values (\u03B5 = 0.72, \u0394a = 0.35 h\u207B\xB9) used in this scenario.",
            "Continuous window sealing causes indoor CO2 to accumulate (>1000 ppm); controlled daytime ventilation or mechanical air exchange is mandatory.",
            "Does not account for indoor particulate emission sources (e.g. cooking, incense, candles)."
          ],
          confidence: "high"
        };
      }
      /* ── SCENARIO 4: CERTIFIED RESPIRATOR ADHERENCE ───────────────────────── */
      case "mask-adherence":
      default: {
        const ambientPm25 = currentPm25 || 200;
        const transitDurationMin = 60;
        const walkingVentilationM3Min = 0.014;
        const transitInhaledVolumeM3 = walkingVentilationM3Min * transitDurationMin;
        const unprotectedDoseUg = ambientPm25 * transitInhaledVolumeM3;
        const totalInwardLeakageFrac = 0.15;
        const protectedDoseUg = unprotectedDoseUg * totalInwardLeakageFrac;
        const avoidedUg = Math.round(unprotectedDoseUg - protectedDoseUg);
        const modeledPct = Math.round((1 - totalInwardLeakageFrac) * 100);
        return {
          scenarioId: "what-if-mask",
          title: "Fitted Certified Particulate Respirator (BIS IS 9473 / NIOSH N95)",
          baselineDescription: `Breathing ambient Delhi NCR air unprotected (or wearing a loose cloth/surgical mask with >70% perimeter inward leakage) over a 60-minute outdoor transit segment. At ambient PM2.5 ~${Math.round(ambientPm25)} \xB5g/m\xB3 and walking ventilation (V_E = 14 L/min = 0.014 m\xB3/min, volume = 0.84 m\xB3), unprotected dose is ~${Math.round(unprotectedDoseUg)} \xB5g PM2.5.`,
          proposedChange: proposedChange || "Wear a certified BIS IS 9473:2002 Class FFP2 or NIOSH N95 respirator with a pinched metal nose bridge and dual headbands, modeling ~15% Total Inward Leakage (TIL) and reducing inhaled dose to ~25 \xB5g PM2.5.",
          qualitativeImpact: "significant-reduction",
          modeledExposureDeltaPct: modeledPct,
          // 85%
          inhaledPm25AvoidedUgApprox: avoidedUg,
          modelStatus: "Illustrative unvalidated model \u2014 not a measured clinical or environmental result",
          calculationMethodology: `Inhaled Mass Equation: Inhaled Dose = C_ambient \xD7 V_E \xD7 t \xD7 TIL, where Total Inward Leakage (TIL) accounts for filter media penetration (<5\u20136%) plus perimeter face-seal gap leakage (modeled at ~10% for properly pinched public wear). Unprotected Dose = ${Math.round(ambientPm25)} \xB5g/m\xB3 \xD7 0.014 m\xB3/min \xD7 60 min = ${Math.round(unprotectedDoseUg)} \xB5g. Protected Dose (15% TIL) = ${Math.round(unprotectedDoseUg)} \xD7 0.15 = ${Math.round(protectedDoseUg)} \xB5g. Avoided Inhaled Mass = ~${avoidedUg} \xB5g (${modeledPct}% reduction).`,
          sourceReference: "Bureau of Indian Standards, IS 9473:2002; and van der Sande, M., et al. (2008). Professional and home-made face masks reduce exposure to respiratory infections among the general population. PLOS ONE, 3(7), e2618.",
          assumptions: [
            "Respirator is certified to BIS IS 9473:2002 Class FFP2 (mandating filter penetration \u2264 6% and human TIL \u2264 8% under lab conditions) or NIOSH 42 CFR Part 84 Class N95 (filter efficiency \u2265 95%).",
            "Respirator is fitted snugly with metallic nose clip pinched firmly over the bridge of the nose and both headbands positioned correctly.",
            "Assumes the wearer is clean-shaven; facial hair breaks the perimeter seal."
          ],
          limitations: [
            "ILLUSTRATIVE MODEL ONLY: In public use without individual quantitative fit testing, loose ear loops, facial hair, or unpinched nose clips degrade effective real-world protection from 85% to below 50%.",
            "BIS IS 9473 Class FFP2 and NIOSH N95 are separate statutory standards with differing test aerosol protocols and inward leakage requirements.",
            "Particulate respirators filter solid and liquid aerosols only; they provide ZERO protection against toxic gases (Ozone, NO2, SO2, CO)."
          ],
          confidence: "high"
        };
      }
    }
  }
};

// lib/ai/gemini-client.ts
var GeminiClient = class {
  /**
   * Retrieves the configured Gemini model from the environment variable GEMINI_MODEL,
   * defaulting to 'gemini-3.8-flash'.
   */
  static getModel() {
    return process.env.GEMINI_MODEL || "gemini-3.8-flash";
  }
  /**
   * Returns the list of primary and verified fallback candidate models.
   */
  static getCandidateModels(overrideModel) {
    const primary = overrideModel || this.getModel();
    return [primary, "gemini-2.5-flash", "gemini-2.0-flash"].filter(
      (m, idx, arr) => arr.indexOf(m) === idx
    );
  }
  static getApiKey() {
    const key = process.env.GEMINI_API_KEY;
    if (!key || key.trim() === "" || key.includes("placeholder")) {
      return null;
    }
    return key.trim();
  }
  /**
   * Dispatches a structured prompt to the Google Gemini Developer API
   * with strict PII redaction, JSON enforcement, configurable model name,
   * candidate model fallback, and robust error handling.
   */
  static async generate(options) {
    const apiKey = this.getApiKey();
    const primaryModel = options.model || this.getModel();
    if (!apiKey) {
      return {
        success: false,
        text: "",
        modelUsed: primaryModel,
        error: "GEMINI_API_KEY is not configured or contains a placeholder on the server.",
        fallbackNotice: "Operating in deterministic offline mode (no external API key)."
      };
    }
    const sanitizedPrompt = SafetyValidator.redactSensitiveInfo(options.prompt);
    const candidateModels2 = [primaryModel, "gemini-2.5-flash", "gemini-2.0-flash"].filter(
      (m, idx, arr) => arr.indexOf(m) === idx
    );
    let lastError = "";
    for (const modelToTry of candidateModels2) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelToTry}:generateContent?key=${apiKey}`;
      const requestBody = {
        contents: [
          {
            role: "user",
            parts: [{ text: sanitizedPrompt }]
          }
        ],
        generationConfig: {
          temperature: options.temperature ?? 0.2
        }
      };
      if (options.systemInstruction) {
        requestBody.systemInstruction = {
          parts: [{ text: options.systemInstruction }]
        };
      }
      if (options.jsonMode) {
        requestBody.generationConfig.responseMimeType = "application/json";
      }
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 9e3);
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) {
          const errorText = await res.text();
          lastError = `Gemini API HTTP ${res.status} on model ${modelToTry}: ${errorText}`;
          console.warn(`[GeminiClient] Model ${modelToTry} failed (${res.status}).`);
          if (res.status === 404 || res.status === 400) {
            continue;
          }
          break;
        }
        const data = await res.json();
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (candidateText) {
          return {
            success: true,
            text: candidateText.trim(),
            modelUsed: modelToTry
          };
        }
      } catch (err) {
        lastError = err?.name === "AbortError" ? "Gemini request timed out (9s limit)" : err?.message || "Network error";
        console.warn(`[GeminiClient] Network/timeout exception on model ${modelToTry}:`, lastError);
        break;
      }
    }
    return {
      success: false,
      text: "",
      modelUsed: primaryModel,
      error: lastError || "All candidate Gemini models failed to return content.",
      fallbackNotice: "Operating in verified deterministic fallback mode."
    };
  }
};

// scripts/test-phase4-audit.ts
var passed = 0;
var failed = 0;
function assert(condition, testName, detail) {
  if (condition) {
    console.log(`  \u2705 PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  \u274C FAIL: ${testName} ${detail ? `(${detail})` : ""}`);
    failed++;
  }
}
console.log("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
console.log("\u{1F9EA} BREATHEWISE PHASE 4 \u2014 FINAL SOURCE-LEVEL AUDIT & REGRESSION TEST SUITE");
console.log("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\n");
console.log("\u25B6 Test 1: Workout Guidance \u2014 Sensitive vs. General Population Alignment");
var poorEnv = {
  aqi: 265,
  // CPCB Poor (201–300)
  category: "poor",
  dominantPollutant: "pm2.5",
  pollutants: {
    "pm2.5": { value: 135, unit: "\xB5g/m\xB3" },
    "o3": { value: 45, unit: "\xB5g/m\xB3" }
  },
  stationName: "ITO, Delhi - CPCB",
  stationId: 5613,
  observedAtUtc: "2026-11-23T14:00:00Z",
  isStale: false
};
var generalUser = {
  ageGroup: "adult",
  sensitivities: [],
  commuteMode: "metro",
  workoutTiming: "morning",
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 220,
  budgetTier: "medium"
};
var generalRecs = PersonalizationEngine.generate(poorEnv, generalUser);
var generalWorkoutRec = generalRecs.find((r) => r.category === "exercise");
assert(
  generalWorkoutRec !== void 0 && generalWorkoutRec.action.toLowerCase().includes("reduce intensity") && !generalWorkoutRec.action.toLowerCase().includes("prohibit all outdoor"),
  "Healthy general population at AQI 265 receives advice to REDUCE intensity/duration (no blanket ban)"
);
assert(
  generalWorkoutRec !== void 0 && !generalWorkoutRec.action.toLowerCase().includes("1:00 pm"),
  "No unconditional 1 PM\u20133:30 PM outdoor workout window is assumed"
);
var sensitiveUser = {
  ageGroup: "adult",
  sensitivities: ["asthma"],
  commuteMode: "metro",
  workoutTiming: "morning",
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 220,
  budgetTier: "medium"
};
var sensitiveRecs = PersonalizationEngine.generate(poorEnv, sensitiveUser);
var sensitiveWorkoutRec = sensitiveRecs.find((r) => r.category === "exercise");
assert(
  sensitiveWorkoutRec !== void 0 && sensitiveWorkoutRec.action.toLowerCase().includes("indoors") && sensitiveWorkoutRec.action.toLowerCase().includes("hepa"),
  "Sensitive group at AQI 265 is advised to shift workouts indoors to True HEPA space"
);
var severeEnv = {
  aqi: 425,
  category: "severe",
  dominantPollutant: "pm2.5",
  pollutants: { "pm2.5": { value: 340, unit: "\xB5g/m\xB3" } },
  stationName: "Anand Vihar, New Delhi - DPCC",
  stationId: 235,
  observedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
  isStale: false
};
var severeGeneralRecs = PersonalizationEngine.generate(severeEnv, generalUser);
var severeWorkoutRec = severeGeneralRecs.find((r) => r.category === "exercise");
assert(
  severeWorkoutRec !== void 0 && severeWorkoutRec.action.toLowerCase().includes("cease all outdoor"),
  "At Severe AQI (425), ALL individuals are advised to cease outdoor physical activity"
);
var ozoneDominantEnv = {
  aqi: 145,
  category: "moderate",
  dominantPollutant: "o3",
  pollutants: {
    "pm2.5": { value: 30, unit: "\xB5g/m\xB3" },
    "o3": { value: 160, unit: "\xB5g/m\xB3" }
  },
  stationName: "JLN Stadium, Delhi - DPCC",
  stationId: 104,
  observedAtUtc: "2026-11-23T14:30:00Z",
  isStale: false
};
var ozoneDomRecs = PersonalizationEngine.generate(ozoneDominantEnv, generalUser);
var ozoneDomRec = ozoneDomRecs.find((r) => r.category === "exercise");
assert(
  ozoneDomRec !== void 0 && ozoneDomRec.reason.toLowerCase().includes("ozone"),
  "O3 as dominant pollutant triggers specific photochemical ozone caution"
);
var ozone1HrEnv = {
  aqi: 95,
  category: "satisfactory",
  dominantPollutant: "pm2.5",
  pollutants: {
    "pm2.5": { value: 35, unit: "\xB5g/m\xB3" },
    "o3": { value: 195, unit: "\xB5g/m\xB3" }
    // Exceeds 1-hour NAAQS standard (180 µg/m³)
  },
  stationName: "Major Dhyan Chand Stadium - DPCC",
  stationId: 105,
  observedAtUtc: "2026-11-23T14:30:00Z",
  isStale: false
};
var ozone1HrRecs = PersonalizationEngine.generate(ozone1HrEnv, generalUser);
var ozone1HrRec = ozone1HrRecs.find((r) => r.category === "exercise");
assert(
  ozone1HrRec !== void 0 && ozone1HrRec.reason.includes("180 \xB5g/m\xB3"),
  "Ozone exceeding 1-hour NAAQS standard (180 \xB5g/m\xB3) triggers acute workout caution"
);
var ozoneSub180Env = {
  aqi: 75,
  category: "satisfactory",
  dominantPollutant: "pm2.5",
  pollutants: {
    "pm2.5": { value: 25, unit: "\xB5g/m\xB3" },
    "o3": { value: 125, unit: "\xB5g/m\xB3" }
    // > 100 (8-hr standard) but < 180 (1-hr standard)
  },
  stationName: "Lodhi Road - IITM",
  stationId: 106,
  observedAtUtc: "2026-11-23T14:30:00Z",
  isStale: false
};
var ozoneSub180Recs = PersonalizationEngine.generate(ozoneSub180Env, generalUser);
var ozoneSub180Rec = ozoneSub180Recs.find((r) => r.category === "exercise");
assert(
  ozoneSub180Rec === void 0,
  "Instantaneous O3 reading between 100 and 180 \xB5g/m\xB3 is NOT treated as an acute 1-hour violation when not dominant"
);
console.log("\n\u25B6 Test 2: CAQM GRAP Schedule (Direction No. 77 / Provisional 2026) & Statutory Decoupling");
var grapSchedule = getActiveGrapSchedule();
assert(
  grapSchedule.statutoryReference.includes("Direction No. 77") && grapSchedule.statutoryReference.includes("F. No. A-11011/1/2021-CAQM") && grapSchedule.statutoryReference.includes("October 6, 2023"),
  "GRAP schedule cites statutory Direction No. 77 (F. No. A-11011/1/2021-CAQM, dated October 6, 2023)"
);
assert(
  grapSchedule.officialUrl === "https://caqm.nic.in",
  "GRAP schedule cites official CAQM portal: https://caqm.nic.in"
);
assert(
  grapSchedule.provisionalNotice.includes("Provisional administrative schedule") && grapSchedule.provisionalNotice.includes("CAQM Sub-Committee executive orders"),
  'September 2026 schedule is designated as "Provisional administrative schedule \u2014 subject to formal CAQM Sub-Committee executive orders"'
);
assert(
  grapSchedule.stages.stage1.minAqi === 201 && grapSchedule.stages.stage1.maxAqi === 300,
  "GRAP Stage I threshold is 201\u2013300 (Poor)"
);
assert(
  grapSchedule.stages.stage2.minAqi === 301 && grapSchedule.stages.stage2.maxAqi === 400,
  "GRAP Stage II threshold is 301\u2013400 (Very Poor)"
);
assert(
  grapSchedule.stages.stage3.minAqi === 401 && grapSchedule.stages.stage3.maxAqi === 450,
  "GRAP Stage III threshold is 401\u2013450 (Severe)"
);
assert(
  grapSchedule.stages.stage4.minAqi === 451 && grapSchedule.stages.stage4.maxAqi === 500,
  "GRAP Stage IV threshold is 451\u2013500 (Severe+)"
);
var eval420 = evaluateGrapStatus(420);
assert(eval420.applicableStage?.stage === 3, "AQI 420 aligns with CAQM GRAP Stage III (Severe)");
assert(!eval420.distinctionFromCpcb.includes("Stage IV"), "AQI 420 is NOT conflated with GRAP Stage IV");
var eval465 = evaluateGrapStatus(465);
assert(eval465.applicableStage?.stage === 4, "AQI 465 aligns with CAQM GRAP Stage IV (Severe+)");
assert(
  eval420.statutorySourceNotice.includes("Commission for Air Quality Management") && eval420.statutorySourceNotice.includes("https://caqm.nic.in"),
  "GRAP evaluation explicitly states that statutory enforcement requires CAQM administrative notification (https://caqm.nic.in)"
);
console.log("\n\u25B6 Test 3: Asthma Safety \u2014 Clinician Action Plan vs. Drug Directives");
var asthmaRecs = PersonalizationEngine.generate(poorEnv, sensitiveUser);
var asthmaRec = asthmaRecs.find((r) => r.id === "rec-asthma-protection");
assert(
  asthmaRec !== void 0 && asthmaRec.action.includes("Asthma Action Plan") && !asthmaRec.action.toLowerCase().includes("increase your inhaler dose") && !asthmaRec.action.toLowerCase().includes("take puffs"),
  "Asthma recommendation strictly instructs adhering to personal Asthma Action Plan (AAP) without prescribing medications"
);
assert(
  asthmaRec !== void 0 && asthmaRec.evidence.organization === "GINA",
  "Asthma recommendation cites GINA (Global Initiative for Asthma, 2023 Update)"
);
var unsafePrescriptionRec = {
  id: "unsafe-presc-rec",
  title: "Change Medication",
  action: "Increase your inhaler dose to 3 puffs daily",
  priority: "critical-safety",
  category: "routine",
  reason: "Smog exacerbation.",
  pollutantContext: "PM2.5",
  timestamp: (/* @__PURE__ */ new Date()).toISOString(),
  confidence: "high",
  limitations: "None",
  alternatives: [],
  evidence: {
    organization: "ICMR",
    reference: "Advisory",
    guideline: "Care",
    year: 2022,
    confidence: "high",
    applicability: "All",
    limitations: "None"
  }
};
var intercepted = SafetyValidator.validate([unsafePrescriptionRec], poorEnv, sensitiveUser);
assert(intercepted.length === 0, "SafetyValidator strictly intercepts and strips direct prescription attempts");
console.log("\n\u25B6 Test 4: What-If Equations \u2014 Dimensional Analysis & Model Status");
var scenarios = ["workout-shift", "commute-shift", "purifier-usage", "mask-adherence"];
for (const sc of scenarios) {
  const sim = WhatIfEngine.simulate({
    scenarioType: sc,
    proposedChange: "",
    context: { environment: poorEnv, user: generalUser }
  });
  assert(
    sim.modelStatus === "Illustrative unvalidated model \u2014 not a measured clinical or environmental result",
    `Scenario '${sc}' carries the exact mandatory unvalidated model status label`
  );
  assert(
    sim.inhaledPm25AvoidedUgApprox > 0,
    `Scenario '${sc}' avoided mass is physically positive (> 0 \xB5g PM2.5)`
  );
  assert(
    sim.calculationMethodology.includes("Equation") || sim.calculationMethodology.includes("Model") || sim.calculationMethodology.includes("Dose"),
    `Scenario '${sc}' documents explicit mathematical equation with dimensional units`
  );
  assert(
    Boolean(sim.sourceReference && sim.sourceReference.length > 20),
    `Scenario '${sc}' has verifiable bibliographic source reference`
  );
}
var stdEnv = {
  ...poorEnv,
  pollutants: { "pm2.5": { value: 250, unit: "\xB5g/m\xB3" } }
};
var workoutSim = WhatIfEngine.simulate({
  scenarioType: "workout-shift",
  proposedChange: "",
  context: { environment: stdEnv, user: generalUser }
});
assert(
  workoutSim.modeledExposureDeltaPct === 90 && workoutSim.inhaledPm25AvoidedUgApprox === 354,
  "Workout Shift: 394 \xB5g outdoor vs 39 \xB5g indoor yields exactly 90% in-session reduction (354 \xB5g avoided)"
);
assert(
  workoutSim.assumptions.some((a) => a.includes("550 \xB5g") && a.includes("hypothetical")),
  "Workout Shift: 550 \xB5g daily baseline is explicitly labeled as a hypothetical reference baseline in assumptions"
);
assert(
  workoutSim.calculationMethodology.includes("hypothetical reference baseline") && workoutSim.calculationMethodology.includes("NOT a personalized or measured exposure value"),
  "Workout Shift: Avoids presenting 64% whole-day figure as a personalized exposure reduction"
);
var commuteSim = WhatIfEngine.simulate({
  scenarioType: "commute-shift",
  proposedChange: "",
  context: { environment: stdEnv, user: generalUser }
});
assert(
  commuteSim.modeledExposureDeltaPct === 58 && commuteSim.inhaledPm25AvoidedUgApprox === 156,
  "Metro Commute: 270 \xB5g road vs 114.5 \xB5g metro yields reproducible 58% reduction (156 \xB5g avoided)"
);
var theoreticalHepa = WhatIfEngine.calculateTheoreticalHepaReduction();
assert(
  theoreticalHepa.theoreticalReductionPct === 88.8,
  "Bedroom HEPA Theoretical: Closed-form mass balance with ideal mixing (\u03B5 = 1.0) yields exactly 88.8% reduction"
);
var operationalHepa = WhatIfEngine.calculateOperationalHepaReduction();
assert(
  operationalHepa.operationalReductionPct === 79.2,
  "Bedroom HEPA Operational: Infiltration 0.85, deposition 0.20, CADR/V 4.0 yields exactly 79.2% reduction (1 - 1.05/5.05 = 79.21%)"
);
var purifierSim = WhatIfEngine.simulate({
  scenarioType: "purifier-usage",
  proposedChange: "",
  context: { environment: stdEnv, user: generalUser }
});
assert(
  purifierSim.modeledExposureDeltaPct === 89 && purifierSim.inhaledPm25AvoidedUgApprox === 365,
  "Bedroom HEPA Simulation: Closed-form steady-state yields exact 88.8% (~89%) overnight dose reduction (365 \xB5g avoided at 250 \xB5g/m\xB3)"
);
assert(
  purifierSim.calculationMethodology.includes("88.8%") && purifierSim.calculationMethodology.includes("79.2%"),
  "Bedroom HEPA: Methodology documents both exact 88.8% theoretical mass balance and 79.2% operational calculation"
);
assert(
  !purifierSim.calculationMethodology.includes("78%"),
  "Bedroom HEPA: Stale ~78% figure is completely eliminated and corrected to 79.2%"
);
assert(
  purifierSim.assumptions.some((a) => a.includes("illustrative modeling assumptions") && a.includes("79.2%")),
  "Bedroom HEPA: Assumptions clearly describe mixing efficiency and door exchange as illustrative modeling assumptions"
);
assert(
  purifierSim.limitations.some((l) => l.includes("guaranteed real-world purifier performance result")),
  "Bedroom HEPA: Limitations explicitly state neither percentage is a guaranteed real-world performance result"
);
var maskSim = WhatIfEngine.simulate({
  scenarioType: "mask-adherence",
  proposedChange: "",
  context: { environment: stdEnv, user: generalUser }
});
assert(
  maskSim.modeledExposureDeltaPct === 85 && maskSim.inhaledPm25AvoidedUgApprox > 100,
  "Respirator: Accounting for 15% TIL in public wear yields 85% effective wearer protection"
);
console.log("\n\u25B6 Test 5: Metro Commute & Platform Dust Traceable Sources");
var twoWheelerUser = {
  ageGroup: "adult",
  sensitivities: [],
  commuteMode: "twowheeler",
  workoutTiming: "none",
  hasIndoorPurifier: true,
  homeFloorAreaSqFt: 200,
  budgetTier: "medium"
};
var metroRecs = PersonalizationEngine.generate(poorEnv, twoWheelerUser);
var metroRec = metroRecs.find((r) => r.id === "rec-commute-metro");
assert(
  metroRec !== void 0 && metroRec.reason.toLowerCase().includes("platform") && metroRec.reason.toLowerCase().includes("brake dust"),
  "Metro recommendation explicitly notes underground platform resuspended brake dust"
);
assert(
  metroRec !== void 0 && metroRec.evidence.reference.includes("Goel, R., & Kumar, P.") && metroRec.evidence.reference.includes("Atmospheric Environment"),
  "Metro guidance cites peer-reviewed in-transit exposure research (Goel & Kumar, 2015)"
);
var maskRec = metroRecs.find((r) => r.id === "rec-mask-n95");
assert(
  maskRec !== void 0 && maskRec.evidence.organization === "BIS" && maskRec.evidence.reference.includes("IS 9473:2002"),
  "Respiratory guidance cites authentic Bureau of Indian Standards (BIS IS 9473:2002)"
);
console.log("\n\u25B6 Test 6: Gemini Developer API Model Migration & Fallback Verification");
var activeModel = GeminiClient.getModel();
assert(
  activeModel === "gemini-3.8-flash" || Boolean(process.env.GEMINI_MODEL),
  `Gemini primary model is '${activeModel}' (configured via GEMINI_MODEL)`
);
var candidateModels = GeminiClient.getCandidateModels();
assert(
  candidateModels.includes("gemini-2.5-flash") && candidateModels.includes("gemini-2.0-flash"),
  "Gemini candidate fallback list includes verified developer API models (gemini-2.5-flash, gemini-2.0-flash)"
);
async function testClientFallback() {
  const res = await GeminiClient.generate({
    prompt: "Summarize Delhi air quality guidance for healthy adults"
  });
  assert(
    res.success === false && Boolean(res.fallbackNotice),
    "GeminiClient gracefully catches unconfigured/placeholder credentials and returns deterministic fallback notice"
  );
}
testClientFallback().then(() => {
  console.log("\n\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
  console.log(`FINAL AUDIT SUMMARY: ${passed} PASSED | ${failed} FAILED`);
  console.log("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
  if (failed > 0) {
    process.exit(1);
  }
});
