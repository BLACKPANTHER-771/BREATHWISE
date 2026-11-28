import { RECOMMENDATION_RULES } from './rules'
import { SafetyValidator } from './safety'
import { RecommendationScorer } from './scoring'
import { DEFAULT_USER_CONTEXT } from './context'
import type { UserContext, EnvironmentalContext, PersonalizedRecommendation } from './types'

export class PersonalizationEngine {
  /**
   * Generates deterministic, safety-verified, evidence-backed recommendations
   * for a specific environmental and user context.
   */
  static generate(
    env: EnvironmentalContext,
    user: Partial<UserContext> = {}
  ): PersonalizedRecommendation[] {
    const activeUser: UserContext = {
      ...DEFAULT_USER_CONTEXT,
      ...user,
      sensitivities: user.sensitivities ?? DEFAULT_USER_CONTEXT.sensitivities,
    }

    // 1. Evaluate all registered recommendation rules
    const rawRecommendations: PersonalizedRecommendation[] = []
    for (const rule of RECOMMENDATION_RULES) {
      try {
        const rec = rule.evaluate(env, activeUser)
        if (rec) {
          rawRecommendations.push(rec)
        }
      } catch (err) {
        console.error(`Error evaluating rule ${rule.id}:`, err)
      }
    }

    // 2. Validate against non-negotiable medical safety rules (CO2 safety, exercise limits, HEPA purity)
    const safetyVerified = SafetyValidator.validate(rawRecommendations, env, activeUser)

    // 3. Rank by priority and user context relevance
    const ranked = RecommendationScorer.rank(safetyVerified, env, activeUser)

    return ranked
  }
}
