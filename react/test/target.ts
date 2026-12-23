import { port } from '../port'

// Shared by both frameworks' utils, so it can't import either framework
export const target = process.env.URBANSTATS_TEST_TARGET ?? `http://localhost:${port()}`
