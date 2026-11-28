import type { PersonalizedRecommendation, UserContext, EnvironmentalContext } from './types'

export class RecommendationScorer {
  /**
   * Sorts and scores recommendations deterministically based on priority and user relevance.
   */
  static rank(
    recs: PersonalizedRecommendation[],
    env: EnvironmentalContext,
    user: UserContext
  ): PersonalizedRecommendation[] {
    const priorityWeight: Record<string, number> = {
      'critical-safety': 1000,
      'high': 500,
      'general': 100,
    }

    return [...recs].sort((a, b) => {
      let scoreA = priorityWeight[a.priority] || 0
      let scoreB = priorityWeight[b.priority] || 0

      // Boost if category directly matches user context
      if (a.category === 'exercise' && user.workoutTiming !== 'none') scoreA += 50
      if (b.category === 'exercise' && user.workoutTiming !== 'none') scoreB += 50

      if (a.category === 'commute' && user.commuteMode !== 'wfh') scoreA += 50
      if (b.category === 'commute' && user.commuteMode !== 'wfh') scoreB += 50

      // Boost sensitive routine protocol if user has health sensitivity
      if (a.id === 'rec-sensitive-protocol' && user.sensitivities.length > 0) scoreA += 80
      if (b.id === 'rec-sensitive-protocol' && user.sensitivities.length > 0) scoreB += 80

      return scoreB - scoreA
    })
  }
}
