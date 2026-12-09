/**
 * A transparent triage estimate, not a food-safety certification or an AI
 * probability. We keep each input contribution visible to callers.
 */
const BASE_RISK: Record<string, Record<string, number>> = {
  cooked_meals: { room_temperature: 45, hot_heated: 20, refrigerated: 10, frozen: 1 },
  bakery: { room_temperature: 20, hot_heated: 15, refrigerated: 8, frozen: 1 },
  raw_produce: { room_temperature: 12, hot_heated: 20, refrigerated: 6, frozen: 1 },
  dairy: { room_temperature: 55, hot_heated: 65, refrigerated: 12, frozen: 1 },
  catering_event: { room_temperature: 40, hot_heated: 25, refrigerated: 10, frozen: 1 },
  packaged_food: { room_temperature: 5, hot_heated: 8, refrigerated: 3, frozen: 1 },
}

const HOURLY_INCREASE: Record<string, Record<string, number>> = {
  cooked_meals: { room_temperature: 7, hot_heated: 3, refrigerated: 0.8, frozen: 0.1 },
  bakery: { room_temperature: 2, hot_heated: 1.5, refrigerated: 0.4, frozen: 0.1 },
  raw_produce: { room_temperature: 2, hot_heated: 3, refrigerated: 0.5, frozen: 0.1 },
  dairy: { room_temperature: 9, hot_heated: 8, refrigerated: 1, frozen: 0.1 },
  catering_event: { room_temperature: 6, hot_heated: 3, refrigerated: 0.8, frozen: 0.1 },
  packaged_food: { room_temperature: 0.5, hot_heated: 1, refrigerated: 0.2, frozen: 0.05 },
}

const TIPS: Record<'high' | 'medium' | 'low', string[]> = {
  high: ['Prioritise pickup immediately', 'Use insulated transport where appropriate', 'Check food condition before distribution'],
  medium: ['Arrange pickup soon', 'Keep the stated storage condition during transport', 'Check containers are sealed'],
  low: ['Maintain the stated storage condition', 'Confirm food condition at handover'],
}

export interface SpoilageInput {
  foodType: string
  storage: string
  preparedAt?: Date
  quantity: number
}

export interface SpoilagePrediction {
  risk: number
  tier: 'high' | 'medium' | 'low'
  /** Data completeness, not a statistical model-confidence claim. */
  confidence: number
  tips: string[]
  features: { base: number; timeDecay: number; batchFactor: number }
  method: 'rule-based'
  assumptions: string[]
}

export class SpoilageService {
  static async predict(input: SpoilageInput): Promise<SpoilagePrediction> {
    const base = BASE_RISK[input.foodType]?.[input.storage] ?? 25
    const elapsedHours = input.preparedAt
      ? Math.max(0, (Date.now() - input.preparedAt.getTime()) / 3_600_000)
      : 0
    const hourlyIncrease = HOURLY_INCREASE[input.foodType]?.[input.storage] ?? 2
    // Quantity alone does not tell us anything reliable about temperature or handling.
    const timeDecay = Math.min(elapsedHours * hourlyIncrease, 80)
    const risk = Math.min(100, Math.round(base + timeDecay))
    const tier = risk >= 70 ? 'high' : risk >= 35 ? 'medium' : 'low'
    const assumptions = [
      'This is a rule-based triage estimate, not a food-safety clearance.',
      'Storage condition is self-reported; no temperature log was provided.',
      input.preparedAt
        ? `Preparation time indicates approximately ${elapsedHours.toFixed(1)} hours of elapsed time.`
        : 'Preparation time was not supplied, so elapsed-time risk is not included.',
    ]

    return {
      risk, tier, tips: TIPS[tier],
      confidence: Number((input.preparedAt ? 0.8 : 0.55).toFixed(2)),
      features: { base, timeDecay: Math.round(timeDecay), batchFactor: 0 },
      method: 'rule-based',
      assumptions,
    }
  }
}
