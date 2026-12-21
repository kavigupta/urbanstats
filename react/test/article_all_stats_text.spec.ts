import { checkAllCategoryBoxes, downloadCSV, saveSnapshot, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function parseCSVRow(line: string): string[] {
    return Array.from(line.matchAll(/"((?:[^"]|"")*)"/g), match => match[1].replaceAll('""', '"'))
}

/** One `column: value` line per column, so a changed statistic is a one-line diff. */
function transposeCSV(csv: string): string {
    const [header, row] = csv.trim().split('\n').map(parseCSVRow)
    return header.map((column, i) => `${column}: ${row[i]}`).join('\n')
}

for (const [name, longname] of [
    ['california', 'California, USA'],
    ['zip-10001', '10001, USA'],
    ['detroit-urban-center', 'Detroit Urban Center, Canada-USA'],
    ['toronto-cma', 'Toronto CMA, ON, Canada'],
    ['sydney-sua', 'Sydney SUA, Australia'],
    ['india', 'India'],
]) {
    urbanstatsFixture(`all stats text ${name}`, `${target}/article.html?longname=${encodeURIComponent(longname)}`, { beforeEach: waitForLoading }, () => {
        test(`${name}-all-stats-text`, async ({ page }, testInfo) => {
            await checkAllCategoryBoxes(page)
            saveSnapshot(testInfo, `${name}-all-stats.txt`, transposeCSV(await downloadCSV(page)))
        })
    })
}
