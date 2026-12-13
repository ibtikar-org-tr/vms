export interface HomeStatsOverview {
  totalMembers: number
  cycleGrowthPercentage: number
  telegramActive: number
  newMembers: number
  countriesCount: number
  universitiesCount: number
}

export interface HomeStatsGenderDistribution {
  maleCount: number
  femaleCount: number
  malePercentage: number
  femalePercentage: number
}

export interface HomeStatsAgeDistributionItem {
  group: string
  count: number
}

export interface HomeStatsResponse {
  volunteering: { volunteers: number; participants: number; events: number; hours: number } | null
  overview: HomeStatsOverview
  genderDistribution: HomeStatsGenderDistribution
  ageDistribution: HomeStatsAgeDistributionItem[]
}
