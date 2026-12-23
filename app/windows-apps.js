const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { statSync, realpathSync, readdirSync } = require("node:fs");
const { win32: path } = require("node:path");

const office = (exe) => [
  "Microsoft Office/root/Office16/" + exe,
  "Microsoft Office/Office16/" + exe,
];
const chrome = "Google/Chrome/Application/chrome.exe";
const apps = {
  chrome: { label: "Google Chrome", paths: [chrome], user: chrome },
  edge: {
    label: "Microsoft Edge",
    paths: ["Microsoft/Edge/Application/msedge.exe"],
  },
  word: { label: "Word", paths: office("WINWORD.EXE") },
  excel: { label: "Excel", paths: office("EXCEL.EXE") },
  vscode: {
    label: "VS Code",
    paths: ["Microsoft VS Code/Code.exe"],
    user: "Programs/Microsoft VS Code/Code.exe",
  },
  whatsapp: {
    label: "WhatsApp",
    id: "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App",
  },
  teams: { label: "Teams", id: "MSTeams_8wekyb3d8bbwe!MSTeams" },
  powerpoint: { label: "PowerPoint", paths: office("POWERPNT.EXE") },
  outlook: { label: "Outlook", paths: office("OUTLOOK.EXE") },
  firefox: {
    label: "Firefox",
    paths: ["Mozilla Firefox/firefox.exe"],
    user: "Mozilla Firefox/firefox.exe",
  },
  capcut: {
    label: "CapCut",
    paths: ["CapCut/Apps/CapCut.exe", "CapCut/CapCut.exe"],
    user: [
      "CapCut/Apps/CapCut.exe",
      "CapCut/CapCut.exe",
      "Programs/CapCut/CapCut.exe",
    ],
    // CapCut also installs into a versioned subfolder, e.g.
    // %LOCALAPPDATA%\CapCut\Apps\6.5.0\CapCut.exe, which the fixed
    // paths above miss. Only version-named folders inside these fixed
    // directories are considered, newest version first.
    versioned: {
      exe: "CapCut.exe",
      dirs: ["CapCut/Apps", "Programs/CapCut/Apps"],
    },
  },
  wps: {
    label: "WPS Office",
    paths: [
      "Kingsoft/WPS Office/ksolaunch.exe",
      "Kingsoft/WPS Office/office6/wps.exe",
    ],
    user: [
      "Kingsoft/WPS Office/ksolaunch.exe",
      "Kingsoft/WPS Office/office6/wps.exe",
    ],
  },
  vlc: { label: "VLC", paths: ["VideoLAN/VLC/vlc.exe"] },
  telegram: {
    label: "Telegram",
    paths: ["Telegram Desktop/Telegram.exe"],
    user: "Telegram Desktop/Telegram.exe",
  },
  netflix: {
    label: "Netflix",
    id: "4DF9E0F8.Netflix_mcm4njqhnhss8!NetflixApp",
  },
  ultraviewer: {
    label: "UltraViewer",
    paths: ["UltraViewer/UltraViewer_Desktop.exe"],
    user: "UltraViewer/UltraViewer_Desktop.exe",
  },
  planetvpn: {
    label: "Planet VPN",
    paths: ["Planet VPN/PlanetVPN.exe", "PlanetVPN/PlanetVPN.exe"],
    user: ["Planet VPN/PlanetVPN.exe", "PlanetVPN/PlanetVPN.exe"],
  },
  "3utools": {
    label: "3uTools",
    paths: ["3uTools/3uTools.exe"],
    user: "3uTools/3uTools.exe",
  },
};
const windowsApps = Object.freeze(Object.keys(apps));

function isFile(file) {
  try {
    // Do not follow an install directory or executable redirected elsewhere.
    return (
      statSync(file).isFile() &&
      realpathSync.native(file).toLowerCase() === file.toLowerCase()
    );
  } catch {
    return false;
  }
}

let getPackages;
function registered(family) {
  // A size query checks registration for this user without listing their apps.
  getPackages ??= require("koffi")
    .load("kernel32.dll")
    .func(
      "int GetPackagesByPackageFamily(const char16_t *, void *, void *, void *, void *)",
    );
  const count = Buffer.alloc(4);
  const result = getPackages(family, count, null, Buffer.alloc(4), null);
  return result === 122 && count.readUInt32LE() > 0; // ERROR_INSUFFICIENT_BUFFER
}

// Any installed app can open by name through its Start Menu shortcut.
// Only .lnk files inside the two Start Menu Programs folders count:
// no PATH search, no Desktop/Downloads files, no scripts or documents,
// and the name must match a shortcut name exactly once punctuation and
// spacing are ignored. Uninstallers and Startup entries never launch.
const normalizeAppName = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/\.lnk$/, "")
    .replace(/[^a-z0-9]+/g, "");
const validAppName = (name) =>
  typeof name === "string" &&
  name.length <= 80 &&
  /^[a-z0-9][a-z0-9 .+&-]*$/i.test(name) &&
  !/\.(exe|bat|cmd|ps1|vbs|js|msi|lnk|url)$/i.test(name.trim());
function startMenuRoots(env) {
  const roots = [];
  for (const root of [env.APPDATA, env.ProgramData, env.PROGRAMDATA])
    if (
      typeof root === "string" &&
      /^[a-z]:[\\/]/i.test(root) &&
      !root.split(/[\\/]/).includes("..")
    )
      roots.push(
        path.join(root, "Microsoft", "Windows", "Start Menu", "Programs"),
      );
  return [...new Set(roots.map((root) => root.toLowerCase()))].map((lower) =>
    roots.find((root) => root.toLowerCase() === lower),
  );
}
function scanShortcuts(roots) {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 4 || found.length >= 2000) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.toLowerCase() !== "startup") walk(file, depth + 1);
      } else if (entry.isFile() && /\.lnk$/i.test(entry.name)) found.push(file);
    }
  };
  for (const root of roots) walk(root, 0);
  return found;
}
let shortcutCache = { at: 0, key: "", files: [] };
function resolveStartMenuShortcut(name, { env = process.env, shortcuts } = {}) {
  if (!validAppName(name)) return null;
  const wanted = normalizeAppName(name);
  if (!wanted || wanted.includes("uninstall")) return null;
  const roots = startMenuRoots(env);
  if (!roots.length) return null;
  let files = shortcuts;
  if (!files) {
    const key = roots.join("|").toLowerCase();
    if (shortcutCache.key !== key || Date.now() - shortcutCache.at > 30000)
      shortcutCache = { at: Date.now(), key, files: scanShortcuts(roots) };
    files = shortcutCache.files;
  }
  for (const file of files) {
    if (typeof file !== "string" || !/\.lnk$/i.test(file)) continue;
    const lower = file.toLowerCase();
    if (!roots.some((root) => lower.startsWith(root.toLowerCase() + "\\")))
      continue;
    if (lower.split("\\").includes("startup")) continue;
    const label = path.basename(file).replace(/\.lnk$/i, "");
    if (normalizeAppName(label) === wanted) return { label, file };
  }
  return null;
}
const isWindowsAppName = (name, options) =>
  windowsApps.includes(name) || !!resolveStartMenuShortcut(name, options);

const validRoot = (root) =>
  typeof root === "string" &&
  /^[a-z]:[\\/]/i.test(root) &&
  !root.split(/[\\/]/).includes("..");
// Newest version-named subfolder of a fixed directory holding the exe,
// e.g. CapCut\Apps\6.5.0\CapCut.exe. Nothing outside the fixed
// directory, and no non-version folder name, is ever considered.
function versionedCandidates(app, roots, list) {
  const found = [];
  for (const root of roots) {
    if (!validRoot(root)) continue;
    for (const dir of app.versioned.dirs) {
      const base = path.join(root, dir);
      let entries;
      try {
        entries = list(base);
      } catch {
        continue;
      }
      for (const entry of entries || []) {
        const version = String(entry?.name ?? entry);
        if (!/^\d+(\.\d+){1,3}$/.test(version)) continue;
        found.push({
          version: version.split(".").map(Number),
          file: path.join(base, version, app.versioned.exe),
        });
      }
    }
  }
  return found
    .sort((a, b) => {
      for (let i = 0; i < Math.max(a.version.length, b.version.length); i++) {
        const diff = (b.version[i] || 0) - (a.version[i] || 0);
        if (diff) return diff;
      }
      return 0;
    })
    .map(({ file }) => file);
}

// No PATH search. Only fixed locations, an exact packaged app ID, or an
// exact Start Menu shortcut for an installed app can launch.
async function openWindowsApp(
  name,
  {
    env = process.env,
    exists = isFile,
    installed = registered,
    run = spawn,
    shortcuts,
    list = (dir) => readdirSync(dir, { withFileTypes: true }),
  } = {},
) {
  const launchShortcut = async (shortcut) => {
    const explorer = validRoot(env.SystemRoot)
      ? path.join(env.SystemRoot, "explorer.exe")
      : null;
    if (!explorer || !exists(explorer) || !exists(shortcut.file))
      throw Error("Could not open " + shortcut.label + ".");
    try {
      const child = run(explorer, [shortcut.file], {
        detached: true,
        stdio: "ignore",
        shell: false,
      });
      await once(child, "spawn");
      child.unref();
    } catch {
      throw Error("Could not open " + shortcut.label + ".");
    }
    // Explorer launches the shortcut; the receiving app is not identified.
    return undefined;
  };
  if (!windowsApps.includes(name)) {
    if (!validAppName(name)) throw Error("Unsupported app");
    const shortcut = resolveStartMenuShortcut(name, { env, shortcuts });
    if (!shortcut)
      throw Error(
        name +
          " was not found in the Start Menu. Click its desktop or taskbar icon instead.",
      );
    return launchShortcut(shortcut);
  }
  const app = apps[name];
  const candidates = [];
  const add = (root, relative) => {
    if (/^[a-z]:[\\/]/i.test(root) && !root.split(/[\\/]/).includes(".."))
      candidates.push(path.join(root, relative));
  };
  const args = [];
  if (app.id) {
    try {
      if (installed(app.id.split("!")[0])) add(env.SystemRoot, "explorer.exe");
    } catch {
      throw Error("Could not check whether " + app.label + " is installed.");
    }
    args.push("shell:AppsFolder\\" + app.id);
  } else {
    for (const root of new Set([
      env.ProgramFiles,
      env.ProgramW6432,
      env["ProgramFiles(x86)"],
    ]))
      for (const relative of app.paths) add(root, relative);
    for (const relative of [].concat(app.user || []))
      add(env.LOCALAPPDATA, relative);
    if (app.versioned)
      candidates.push(
        ...versionedCandidates(
          app,
          [
            env.LOCALAPPDATA,
            env.ProgramFiles,
            env.ProgramW6432,
            env["ProgramFiles(x86)"],
          ],
          list,
        ),
      );
  }
  const file = candidates.find(exists);
  if (!file) {
    // A listed app installed somewhere non-standard (a versioned
    // folder the fixed paths miss, say) still has its Start Menu
    // shortcut: use it instead of erroring on an installed app.
    if (!app.id) {
      const shortcut =
        resolveStartMenuShortcut(app.label, { env, shortcuts }) ||
        resolveStartMenuShortcut(name, { env, shortcuts });
      if (shortcut) return launchShortcut(shortcut);
    }
    throw Error(
      app.label +
        " was not found in a standard Windows installation. Click its desktop or taskbar icon instead.",
    );
  }
  try {
    const child = run(file, args, {
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    await once(child, "spawn");
    child.unref();
    // Store apps use Explorer to launch. It isn't the app that should get input.
    if (!app.id) return path.basename(file);
  } catch {
    // A spawn error can contain the user's full installation path.
    throw Error("Could not open " + app.label + ".");
  }
}

module.exports = {
  windowsApps,
  openWindowsApp,
  resolveStartMenuShortcut,
  isWindowsAppName,
  normalizeAppName,
};
