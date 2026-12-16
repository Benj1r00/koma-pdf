import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.join(rootDir, "server");
const clientDir = path.join(rootDir, "client");
const dataDir = path.join(serverDir, "data");
const pidFile = path.join(dataDir, "server.pid");
const logFile = path.join(dataDir, "server.log");
const appWindowProfileDir = path.join(dataDir, "app-window-profile");

const readPortFromEnv = () => {
  const envPath = path.join(serverDir, ".env");
  if (!fs.existsSync(envPath)) {
    return 3000;
  }
  const content = fs.readFileSync(envPath, "utf8");
  const match = /^\s*PORT\s*=\s*(\d+)/m.exec(content);
  return match ? Number(match[1]) : 3000;
};

const isServerHealthy = async (port) => {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(1200),
    });
    return response.ok;
  } catch {
    return false;
  }
};

const ensureBuilt = () => {
  const serverEntry = path.join(serverDir, "dist", "index.js");
  const clientEntry = path.join(clientDir, "dist", "index.html");
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

  if (!fs.existsSync(serverEntry)) {
    fs.mkdirSync(dataDir, { recursive: true });
    const outFd = fs.openSync(logFile, "a");
    const res = spawnSync(npmCmd, ["--prefix", serverDir, "run", "build"], {
      stdio: ["ignore", outFd, outFd],
      shell: true,
      windowsHide: true,
    });
    fs.closeSync(outFd);
    if (res.status !== 0) {
      throw new Error("Не вдалося зібрати сервер");
    }
  }

  if (!fs.existsSync(clientEntry)) {
    fs.mkdirSync(dataDir, { recursive: true });
    const outFd = fs.openSync(logFile, "a");
    const res = spawnSync(npmCmd, ["--prefix", clientDir, "run", "build"], {
      stdio: ["ignore", outFd, outFd],
      shell: true,
      windowsHide: true,
    });
    fs.closeSync(outFd);
    if (res.status !== 0) {
      throw new Error("Не вдалося зібрати клієнт");
    }
  }
};

const startServerBackground = async (port) => {
  ensureBuilt();
  fs.mkdirSync(dataDir, { recursive: true });

  const outFd = fs.openSync(logFile, "a");
  const envFile = path.join(serverDir, ".env");
  const serverArgs = fs.existsSync(envFile)
    ? ["--env-file=.env", "dist/index.js"]
    : ["dist/index.js"];

  const serverProcess = spawn(
    process.execPath,
    serverArgs,
    {
      cwd: serverDir,
      windowsHide: true,
      stdio: ["ignore", outFd, outFd],
    },
  );

  if (serverProcess.pid) {
    fs.writeFileSync(pidFile, String(serverProcess.pid), "utf8");
  }
  fs.closeSync(outFd);

  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await isServerHealthy(port)) {
      return serverProcess;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Сервер не відповів на порту ${port}. Перевірте ${logFile}`);
};

const stopServerProcess = (serverProcess) => {
  if (!serverProcess?.pid) {
    return;
  }

  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(serverProcess.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
  } else {
    serverProcess.kill("SIGTERM");
  }

  if (fs.existsSync(pidFile)) {
    fs.rmSync(pidFile, { force: true });
  }
};

const findAppBrowser = () => {
  const localAppData = process.env.LOCALAPPDATA || "";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";

  const candidates = [
    path.join(programFiles, "Google\\Chrome\\Application\\chrome.exe"),
    path.join(programFilesX86, "Google\\Chrome\\Application\\chrome.exe"),
    path.join(localAppData, "Google\\Chrome\\Application\\chrome.exe"),
    path.join(programFilesX86, "Microsoft\\Edge\\Application\\msedge.exe"),
    path.join(programFiles, "Microsoft\\Edge\\Application\\msedge.exe"),
  ];

  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
};

const openAppWindowAndWait = (url) => {
  const browserPath = findAppBrowser();

  if (browserPath) {
    fs.mkdirSync(appWindowProfileDir, { recursive: true });

    return new Promise((resolve) => {
      const browserProcess = spawn(
        browserPath,
        [
          `--app=${url}`,
          `--user-data-dir=${appWindowProfileDir}`,
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-features=Translate",
        ],
        {
          stdio: "ignore",
        },
      );

      browserProcess.on("exit", () => resolve(true));
      browserProcess.on("error", () => resolve(false));
    });
  }

  const fallback = spawn("cmd.exe", ["/c", "start", "", url], {
    detached: true,
    windowsHide: true,
    stdio: "ignore",
  });
  fallback.unref();
  return Promise.resolve(false);
};

async function main() {
  const port = readPortFromEnv();
  const appUrl = `http://localhost:${port}`;

  let startedServer = null;
  if (!(await isServerHealthy(port))) {
    startedServer = await startServerBackground(port);
  }

  const shouldStopOnExit = await openAppWindowAndWait(appUrl);
  if (startedServer && shouldStopOnExit) {
    stopServerProcess(startedServer);
  }
}

main().catch((err) => {
  fs.mkdirSync(dataDir, { recursive: true });
  const message = err instanceof Error ? err.stack || err.message : String(err);
  fs.appendFileSync(logFile, `[launcher] ${new Date().toISOString()} ${message}\n`);
  process.exit(1);
});
