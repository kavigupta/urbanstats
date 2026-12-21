
/**
 * Returns the port number to use for the dev server.
 * Reads from the PORT environment variable, defaulting to 8000.
 * Kept in sync with port() in urbanstats-persistent-data/urbanstats_persistent_data/utils.py
 * @returns {number} The port number
 */
export function port() {
    return process.env.PORT
        ? parseInt(process.env.PORT, 10) || (() => { throw new Error(`Invalid Port Number ${process.env.PORT}`) })() 
        : 8000
}
/**
 * The quiz backend for a site served on sitePort, so that each site port gets its own. 8000 maps to 54579.
 * @param {number} sitePort
 * @returns {number}
 */
export function persistentPort(sitePort) {
    return sitePort + 46579
}
