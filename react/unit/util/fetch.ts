import { readFile } from 'fs/promises'

import { Agent, setGlobalDispatcher } from 'undici'

import { port } from '../../port'

// Unit tests block the event loop long enough for the dev server to close idle keep-alive sockets
// before undici evicts them, and reusing one fails with ECONNRESET.
setGlobalDispatcher(new Agent({ pipelining: 0 }))

const originalFetch = global.fetch
global.fetch = async (path, ...args) => {
    // Assets the bundler would serve
    if (path instanceof URL && path.protocol === 'file:') {
        return new Response(await readFile(path))
    }
    if (typeof path !== 'string') {
        throw new Error('Unit tests fetch site paths, as strings, or bundled assets, as file URLs')
    }
    return originalFetch(`http://localhost:${port()}${path}`, ...args)
}
