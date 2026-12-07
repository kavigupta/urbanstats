import { z } from 'zod'

export async function github(token = z.string().parse(process.env.GITHUB_TOKEN)): Promise<typeof result> {
    const { context, getOctokit } = await import('@actions/github')

    const octokit = getOctokit(token)

    function currentJobId(): number {
        return z.coerce.number().parse(process.env.CHECK_RUN_ID)
    }

    const result = { context, octokit, currentJobId }
    return result
}
