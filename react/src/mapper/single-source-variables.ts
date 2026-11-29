import statistic_variables_info from '../data/statistic_variables_info'

type MultiSourceInfo = typeof statistic_variables_info['multiSourceVariables'][number][1]

/**
 * A source's variable -> the multi-source variable it is the only source of, which has the same values
 * and is the one to use.
 */
export const singleSourceSetOf = new Map<string, { name: string, info: MultiSourceInfo }>(
    statistic_variables_info.multiSourceVariables
        .filter(([, info]) => info.individualVariables.length === 1)
        .map(([name, info]) => [info.individualVariables[0], { name, info }]),
)
