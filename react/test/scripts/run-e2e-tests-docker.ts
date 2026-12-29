import crypto from 'crypto'
import fs from 'fs/promises'
import net from 'net'
import os from 'os'
import path from 'path'

import { execa, ExecaChildProcess } from 'execa'

import { port as sitePort } from '../../port'

interface RemoteRun {
    context: string
    tests: string[]
    write: boolean
    remoteDebuggingPort: number | undefined
}

export async function runE2eTestsDocker(args: string[], hostArch: boolean, dockerOptions: string[], vncEnabled: boolean, remote: RemoteRun | undefined): Promise<number> {
    const contextArgs = remote ? ['--context', remote.context] : []
    const serverArch = (await execa('docker', [...contextArgs, 'version', '--format', '{{.Server.Arch}}'])).stdout
    const arch = hostArch && serverArch === 'arm64' ? 'arm64' : 'amd64'
    const platform = `linux/${arch}`
    // Tagged per architecture so switching modes doesn't clobber the other mode's image
    const baseImage = `urbanstats-test:${arch}`
    const imageName = `urbanstats-run-e2e-tests-docker:${arch}`
    const repoRoot = path.resolve(process.cwd(), '..')
    // The VNC protocol truncates the password to 8 characters, so there's no point generating more.
    const vnc = vncEnabled ? { port: await freePort(), password: crypto.randomBytes(4).toString('hex') } : null
    const build = async (dockerfile: string, buildContext: string, tag: string, base: string[]): Promise<void> => {
        await execa('docker', [...contextArgs, 'build', '-f', dockerfile, buildContext, '-t', tag, '--platform', platform, ...base.flatMap(image => ['--build-arg', `BASE_IMAGE=${image}`])], { stdio: 'inherit', cwd: repoRoot })
    }
    const runArgs = [
        '--platform', platform,
        ...dockerOptions,
        '--network', 'host',
        ...process.stdout.isTTY ? ['-it'] : [],
        // Empty, so that resolution falls past the host's install to /node_modules, which is
        // built for the container.
        '--mount', 'type=tmpfs,dst=/urbanstats/react/node_modules',
        '-w', '/urbanstats/react',
        // RECORD_OG_TILES: the tile snapshots a card test needs are fetched by the test process, which is in here
        ...(['PORT', 'RECORD_OG_TILES'].flatMap(envVar => process.env[envVar] ? ['-e', `${envVar}=${process.env[envVar]}`] : [])),
        ...vnc ? ['-e', `URBANSTATS_VNC_PASSWORD=${vnc.password}`, '-e', `URBANSTATS_VNC_PORT=${vnc.port}`] : [],
    ]
    const watch = async (run: ExecaChildProcess): Promise<number> => {
        const viewer = vnc ? showVncViewer(vnc.port, vnc.password, run) : undefined
        const result = await run
        await viewer
        return result.exitCode
    }

    // Before the builds, since it fails fast
    if (remote) {
        await openTunnel(remote.context, [vnc?.port, remote.remoteDebuggingPort].filter(port => port !== undefined))
    }
    await build('react/test/Dockerfile', '.', baseImage, [])
    // Not the root, since BuildKit keeps one copy per context directory, and this would evict the checkout's
    await build('react/test/scripts/run-e2e-tests-docker.Dockerfile', 'react', imageName, [baseImage])

    if (!remote) {
        return await watch(execa('docker', ['run', '--rm', ...runArgs, '-v', `${repoRoot}:/urbanstats`, imageName, ...args], { stdio: 'inherit', reject: false }))
    }

    const container = `urbanstats-e2e-${crypto.randomUUID()}`
    const checkoutImage = `${container}:latest`
    try {
        await build('react/test/scripts/run-e2e-tests-remote.Dockerfile', '.', checkoutImage, [imageName])
        await execa('docker', [...contextArgs, 'create', '--name', container, ...runArgs, checkoutImage, ...args])
        // Otherwise the container outlives an interrupted run. Once, so that a second signal ends this process.
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
            process.once(signal, () => { void execa('docker', [...contextArgs, 'kill', container], { reject: false }) })
        }
        const exitCode = await watch(execa('docker', [...contextArgs, 'start', process.stdout.isTTY ? '-ai' : '-a', container], { stdio: 'inherit', reject: false }))
        await copyOutputs(remote, contextArgs, container)
        return exitCode
    }
    finally {
        await execa('docker', [...contextArgs, 'rm', '-f', container], { reject: false })
        await execa('docker', [...contextArgs, 'image', 'rm', checkoutImage], { reject: false })
    }
}

// Makes the site served here reachable on the Docker host's localhost, and `localPorts` there reachable here.
async function openTunnel(context: string, localPorts: number[]): Promise<void> {
    const { stdout: endpoint } = await execa('docker', ['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}'])
    if (!endpoint.startsWith('ssh://')) {
        throw new Error(`--docker-context needs an ssh:// context, but ${context} is ${endpoint}`)
    }
    const tunnel = execa('ssh', [
        '-o', 'ExitOnForwardFailure=yes',
        '-o', 'ControlPath=none',
        // Not localhost, which succeeds if only one of IPv4 and IPv6 is free
        '-R', `127.0.0.1:${sitePort()}:localhost:${sitePort()}`,
        ...localPorts.flatMap(localPort => ['-L', `${localPort}:localhost:${localPort}`]),
        endpoint,
        // Exits when its stdin closes, which it does however this process ends
        'echo ready; cat',
    ], { stderr: 'inherit', reject: false })
    await new Promise<void>((resolve, reject) => {
        tunnel.stdout!.once('data', () => { resolve() })
        void tunnel.then(() => { reject(new Error(`Could not forward port ${sitePort()} to ${endpoint}. Is something there already using it?`)) })
    })
}

async function copyOutputs({ tests, write }: RemoteRun, contextArgs: string[], container: string): Promise<void> {
    const perTest = ['test_snapshots', 'changed_snapshots', 'delta', 'debug_logs', 'failed_attempts', 'videos', 'test-results']
    await Promise.all(perTest.flatMap(dir => tests.map(test => fs.rm(`${dir}/${test}`, { recursive: true, force: true }))))
    const outputs = [
        ...perTest,
        'test_histories',
        ...write ? tests.map(test => `../reference_test_snapshots/${test}`) : [],
        ...process.env.RECORD_OG_TILES ? ['test/assets/og-tiles'] : [],
    ]
    for (const output of outputs) {
        const { exitCode, stderr } = await execa('docker', [...contextArgs, 'cp', `${container}:${path.posix.join('/urbanstats/react', output)}`, path.dirname(output)], { reject: false })
        // A run only makes the directories it has something to put in
        if (exitCode !== 0 && !stderr.includes('Could not find the file')) {
            throw new Error(`Could not copy ${output} from ${container}: ${stderr}`)
        }
    }
}

// A port of its own, so parallel runs don't fight over one.
export function freePort(): Promise<number> {
    return new Promise((resolve) => {
        const server = net.createServer()
        server.listen(0, () => {
            const { port } = server.address() as net.AddressInfo
            server.close(() => { resolve(port) })
        })
    })
}

// The container shares the host's network, or its port is forwarded, so x11vnc's display is on localhost.
async function showVncViewer(vncPort: number, password: string, run: Promise<unknown>): Promise<void> {
    if (os.platform() !== 'darwin') {
        console.warn(`Connect a VNC client to localhost:${vncPort}, password ${password}, to watch the tests`)
        return
    }
    let running = true
    void run.then(() => { running = false })
    while (running) {
        if (await vncIsUp(vncPort)) {
            await execa('open', [`vnc://:${password}@localhost:${vncPort}`], { reject: false })
            return
        }
        await new Promise(resolve => setTimeout(resolve, 500))
    }
}

function vncIsUp(port: number): Promise<boolean> {
    return new Promise((resolve) => {
        const socket = net.connect({ port, host: 'localhost' })
        // The server speaks first. A forwarded port accepts connections before there is a server.
        socket.on('data', () => { socket.destroy(); resolve(true) })
        socket.on('close', () => { resolve(false) })
        socket.on('error', () => { socket.destroy(); resolve(false) })
    })
}
