import { registerHooks } from 'node:module'

// In the site, rspack turns an image import into the image's URL
registerHooks({
    load: (url, context, nextLoad) => /\.(png|svg)$/.test(url)
        ? { format: 'module', source: `export default ${JSON.stringify(url)}`, shortCircuit: true }
        : nextLoad(url, context),
})
