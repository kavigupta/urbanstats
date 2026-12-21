import statistic_variables_info from '../../data/statistic_variables_info'
import { mapStatement, UrbanStatsASTStatement } from '../../urban-stats-script/ast'
import { unparse } from '../../urban-stats-script/parser'
import { assert } from '../../utils/defensive'

const renamedVariables = new Map<string, string>(Object.entries(statistic_variables_info.renamedVariables))

/** Replaces old variable names in a script with their current ones, including in the code of custom nodes. */
export function renameOldVariables(uss: UrbanStatsASTStatement): UrbanStatsASTStatement {
    return mapStatement(uss, {
        expression: (mapped, original) => {
            switch (mapped.type) {
                case 'identifier':
                    return { ...mapped, name: { ...mapped.name, node: renamedVariables.get(mapped.name.node) ?? mapped.name.node } }
                case 'customNode':
                    // the editor shows originalCode, so it has to be updated too
                    assert(original.type === 'customNode', 'mapping changed a customNode into another node')
                    const code = unparse(mapped.expr)
                    return code === unparse(original.expr) ? mapped : { ...mapped, originalCode: code }
                default:
                    return mapped
            }
        },
    })
}
