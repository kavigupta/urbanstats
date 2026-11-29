import statistic_variables_info from '../../data/statistic_variables_info'
import { AnnotatedToken, lex } from '../../urban-stats-script/lexer'

const renamedVariables = new Map<string, string>(Object.entries(statistic_variables_info.renamedVariables))

function isCustomNodeCode(tokens: AnnotatedToken[], i: number): boolean {
    if (i < 2) {
        return false
    }
    const [keyword, bracket] = [tokens[i - 2].token, tokens[i - 1].token]
    return keyword.type === 'keyword' && keyword.value === 'customNode' && bracket.type === 'bracket' && bracket.value === '('
}

/** Replaces old variable names in a script with their current ones, including in the code of custom nodes. */
export function renameOldVariables(code: string): string {
    const tokens = lex({ type: 'single', ident: '' }, code).filter(t => !(t.token.type === 'operator' && t.token.value === 'EOL'))
    let result = ''
    let copiedUpTo = 0
    tokens.forEach(({ token, location }, i) => {
        let replacement: string | undefined
        if (token.type === 'identifier') {
            replacement = renamedVariables.get(token.value)
        }
        else if (token.type === 'string' && isCustomNodeCode(tokens, i)) {
            const renamed = renameOldVariables(token.value)
            replacement = renamed === token.value ? undefined : JSON.stringify(renamed)
        }
        if (replacement !== undefined) {
            result += code.slice(copiedUpTo, location.start.charIdx) + replacement
            copiedUpTo = location.end.charIdx
        }
    })
    return result + code.slice(copiedUpTo)
}
