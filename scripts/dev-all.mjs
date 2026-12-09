import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
require('dotenv').config({ path: join(rootDir, '.env') });
const tsxCli = require.resolve('tsx/cli');
const frontendDir = join(rootDir, 'frontend');
const vitePackageJson = require.resolve('vite/package.json', { paths: [frontendDir] });
const viteCli = join(dirname(vitePackageJson), 'bin', 'vite.js');
const authPort = Number(process.env.AUTH_PORT || process.env.PORT || 3001);
const documentsPort = Number(process.env.DOCUMENTS_PORT || process.env.PORT || 3002);
const storagePort = Number(process.env.STORAGE_PORT || process.env.PORT || 3003);
const gatewayPort = Number(process.env.GATEWAY_PORT || process.env.PORT || 3000);

const processes = [
  {
    name: 'Auth',
    port: authPort,
    probeUrl: `http://127.0.0.1:${authPort}/health`,
    cwd: join(rootDir, 'backend', 'services', 'auth'),
    args: ['--watch', '-r', 'ts-node/register', 'src/main.ts'],
  },
  {
    name: 'Metadata',
    port: documentsPort,
    probeUrl: `http://127.0.0.1:${documentsPort}/health`,
    cwd: join(rootDir, 'backend', 'services', 'documents'),
    args: [tsxCli, 'watch', 'src/main.ts'],
  },
  {
    name: 'Storage',
    port: storagePort,
    probeUrl: `http://127.0.0.1:${storagePort}/health`,
    cwd: join(rootDir, 'backend', 'services', 'storage'),
    args: [tsxCli, 'watch', 'src/main.ts'],
  },
  {
    name: 'Gateway',
    port: gatewayPort,
    probeUrl: `http://127.0.0.1:${gatewayPort}/health`,
    cwd: join(rootDir, 'backend', 'gateway'),
    args: ['--watch', '-r', 'ts-node/register', 'src/main.ts'],
  },
  {
    name: 'Frontend',
    port: 5173,
    probeUrl: 'http://127.0.0.1:5173/',
    isFrontend: true,
    cwd: frontendDir,
    args: [viteCli],
  },
];

let shuttingDown = false;
const children = [];

async function respondsAsExpected(processInfo) {
  try {
    const response = await fetch(processInfo.probeUrl, {
      signal: AbortSignal.timeout(1000),
    });
    if (processInfo.isFrontend) {
      return response.ok && (response.headers.get('content-type') || '').includes('text/html');
    }
    return response.status !== 404 && response.status !== 405;
  } catch {
    return false;
  }
}

function isPortAvailable(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        resolve(false);
      } else {
        reject(error);
      }
    });
    server.listen(port, '127.0.0.1', () => {
      server.close((error) => {
        if (error) reject(error);
        else resolve(true);
      });
    });
  });
}

function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.exitCode = exitCode;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill();
  }
}

async function start() {
  for (const processInfo of processes) {
    if (await respondsAsExpected(processInfo)) {
      console.log(`${processInfo.name} already running on port ${processInfo.port}; reusing it.`);
      continue;
    }
    if (!(await isPortAvailable(processInfo.port))) {
      throw new Error(
        `Port ${processInfo.port} is occupied, but ${processInfo.name} did not respond at ${processInfo.probeUrl}. Stop the conflicting process or configure a different port.`,
      );
    }

    console.log(`Starting ${processInfo.name}...`);
    const child = spawn(process.execPath, processInfo.args, {
      cwd: processInfo.cwd,
      stdio: 'inherit',
    });
    children.push(child);

    child.on('error', (error) => {
      console.error(`${processInfo.name} failed to start:`, error);
      shutdown(1);
    });
    child.on('exit', (code, signal) => {
      if (shuttingDown) return;
      console.error(
        `${processInfo.name} exited${signal ? ` with signal ${signal}` : ` with code ${code}`}. Stopping remaining processes.`,
      );
      shutdown(code ?? 1);
    });
  }
}

process.on('SIGINT', () => shutdown(130));
process.on('SIGTERM', () => shutdown(143));

start().catch((error) => {
  console.error(error.message);
  shutdown(1);
});
