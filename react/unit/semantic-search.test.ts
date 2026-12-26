import assert from 'assert/strict'
import { test } from 'node:test'

import './util/fetch'
import statistic_variables_info from '../src/data/statistic_variables_info'
import { loadStatSemanticSearch } from '../src/semantic-search/semantic-search'

type VariableName = (typeof statistic_variables_info)['variableNames'][number]['varName']

// Written to avoid the statistics' own names. Finding any one of the listed statistics counts.
const queries: [string, VariableName[]][] = [
    ['population density', ['density_pw_1km_census', 'density_pw_1km_ghsl', 'density_aw_census', 'density_aw_ghsl']],
    ['how many people live there', ['population_census', 'population_ghsl']],
    ['population growth since 2010', ['population_change_2010_2020']],
    ['percent hispanic', ['hispanic']],
    ['black population share', ['black']], // eslint-disable-line no-restricted-syntax -- Not a color
    ['share of asian residents', ['asian']],
    ['racial diversity', ['racial_homogeneity']],
    ['how segregated is it', ['segregation', 'local_segregation']],
    ['immigrants', ['foreign_born', 'non_citizen', 'naturalized_citizen']],
    ['people who speak spanish', ['spanish']],
    ['nonreligious people', ['religion_no']],
    ['catholics', ['religion_catholic']],
    ['college educated', ['undergrad', 'graduate', 'undergrad_statcan', 'graduate_statcan']],
    ['people with a PhD or master\'s', ['graduate', 'graduate_statcan']],
    ['median income', ['median_household_income_usd']],
    ['poverty rate', ['poverty']],
    ['rich households', ['household_income_over_100k_usd']],
    ['gen z share', ['gen_z']],
    ['millennials', ['millennial']],
    ['old people', ['silent', 'boomer']],
    ['rent burden', ['rent_over_40_percent', 'housing_cost_30_percent_or_more']],
    ['expensive rent', ['one_br_over_1500', 'two_br_over_1500']],
    ['vacant homes', ['vacancy_rate']],
    ['old housing stock', ['built_pre_1970']],
    ['renters', ['renter']],
    ['homeownership rate', ['renter']],
    ['public transit usage', ['commute_transit', 'commute_transit_incl_wfh']],
    ['biking to work', ['commute_bike', 'commute_bike_incl_wfh']],
    ['working from home', ['commute_work_from_home_incl_wfh']],
    ['long commutes', ['commute_time_over_60', 'commute_time_median']],
    ['car-free households', ['no_vehicle']],
    ['traffic deaths', ['traffic_fatalities_per_capita', 'traffic_fatalities']],
    ['pedestrian deaths', ['ped_cyclist_fatalities_per_capita', 'traffic_ped_cyclist_fatalities']],
    ['obesity rate', ['obesity']],
    ['diabetes', ['diabetes']],
    ['smokers', ['smoking']],
    ['life expectancy', ['life_expectancy_2019']],
    ['people without health insurance', ['uninsured']],
    ['air pollution', ['pm25_pollution']],
    ['green space', ['park_1km']],
    ['distance to hospital', ['hospital_mean_dist', 'hospital_within_10km']],
    ['food deserts', ['grocery_store_within_half_mile', 'grocery_store_within_one_mile', 'grocery_store_within_ten_miles', 'grocery_store_within_twenty_miles']],
    ['how hot is summer', ['high_temp_summer', 'high_temp_jja', 'hot_days']],
    ['cold winters', ['low_temp_djf', 'high_temp_winter', 'high_temp_djf', 'cold_days']],
    ['snow', ['snowfall']],
    ['how rainy', ['rainfall']],
    ['humidity', ['humid_days', 'high_dewpoint']],
    ['sunshine', ['sunny_hours']],
    ['how hilly', ['hilliness']],
    ['altitude', ['elevation']],
    ['land area', ['area']],
    ['2024 election results', ['pres_2024_margin']],
    ['biden vs trump', ['pres_2020_margin']],
    ['swing from 2020 to 2024', ['pres_swing_2020_2024']],
    ['conservative vote share canada 2025', ['canada_2025ge_con_voteshare']],
    ['NDP support', ['canada_2015ge_ndp_voteshare', 'canada_2019ge_ndp_voteshare', 'canada_2021ge_ndp_voteshare', 'canada_2025ge_ndp_voteshare']],
    ['tech workers', ['occupation_computer_math', 'industry_information', 'industry_professional_scientific_technical']],
    ['manufacturing jobs', ['industry_manufacturing', 'occupation_production']],
    ['farmers', ['industry_agriculture_forestry_fishing', 'occupation_agriculture']],
    ['police officers', ['occupation_law_enforcement']],
    ['married people', ['married']],
    ['divorce rate', ['divorced']],
    ['same-sex couples', ['cohabiting_gay']],
    ['adults living with their parents', ['living_with_parents']],
    ['no internet', ['no_internet']],
    ['homes heated with natural gas', ['utility_gas']],
    ['household size', ['household_size_pw']],
    ['disability rate', ['any_disability']],
    ['lack of sleep', ['insufficient_sleep']],
    ['dentist visits', ['dental_visit_last_year']],
    ['toxic waste sites', ['superfund_within_10km', 'superfund_mean_dist']],
    ['lawyers', ['occupation_legal']],
    ['doctors and nurses', ['occupation_health_practitioners', 'industry_healthcare_social', 'occupation_health']],
    ['housing supply', ['housing_per_adult', 'housing_per_person']],
    ['gender gap in college degrees', ['undergrad_gender_gap']],
]

void test('most queries find their statistic in the top 5', async () => {
    const search = await loadStatSemanticSearch()
    const misses = queries.filter(([query, expected]) => {
        const found = search(query).slice(0, 5).map(match => match.statisticIndex)
        return !statistic_variables_info.variableNames.some(({ varName, index }) => expected.includes(varName) && found.includes(index))
    }).map(([query]) => query)
    // The model has no world knowledge, so it is expected to miss some, e.g. "food deserts"
    assert(misses.length <= 18, `Missed ${misses.length} of ${queries.length}: ${misses.join(', ')}`)
})
