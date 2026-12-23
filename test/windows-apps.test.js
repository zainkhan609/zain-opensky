const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { local, validate, tool } = require("../app/commands");
const {
  openWindowsApp,
  resolveStartMenuShortcut,
  isWindowsAppName,
} = require("../app/windows-apps");

test("only Windows advertises and accepts these installed apps", () => {
  const names =
    tool.parameters.properties.steps.items.properties.text.description
      .split(": ")[1]
      .split(", ");
  for (const [label, name] of [
    ["Microsoft Edge", "edge"],
    ["WhatsApp", "whatsapp"],
    ["Microsoft Excel", "excel"],
    ["Word", "word"],
    ["Microsoft Teams", "teams"],
    ["VS Code", "vscode"],
    ["Visual Studio Code", "vscode"],
    ["CapCut", "capcut"],
    ["WPS Office", "wps"],
    ["WPS PDF", "wps"],
    ["VLC", "vlc"],
    ["VLC media player", "vlc"],
    ["Firefox", "firefox"],
    ["PowerPoint", "powerpoint"],
    ["Outlook", "outlook"],
    ["Telegram", "telegram"],
    ["Netflix", "netflix"],
    ["UltraViewer", "ultraviewer"],
    ["Planet VPN", "planetvpn"],
    ["3uTools", "3utools"],
  ]) {
    const input = "Open up my " + label + " app";
    const step = { action: "open", text: name };
    assert.deepEqual(local(input, "en", "win32"), step);
    assert.deepEqual(local("open " + name, "en", "win32"), step);
    for (const platform of ["darwin", "linux"])
      assert.equal(local("open " + name, "en", platform), undefined);
    assert.equal(names.includes(name), process.platform === "win32");
    const proposed = [{ action: "open", text: label }];
    if (process.platform === "win32")
      assert.deepEqual(validate(proposed), [step]);
    else assert.throws(() => validate(proposed), /Unsupported app/);
  }
});

test("paths, extra arguments and Store IDs cannot become launch commands", async () => {
  for (const text of [
    "word /m",
    "edge https://example.org",
    "word and type hello",
    "excel.exe",
    "C:\\Apps\\Code.exe",
    "shell:AppsFolder\\other!App",
    "whatsapp:",
    "__proto__",
  ]) {
    assert.equal(local("open " + text, "en", "win32"), undefined);
    assert.throws(
      () => validate([{ action: "click" }, { action: "open", text }]),
      /Unsupported app/,
    );
    await assert.rejects(
      openWindowsApp(text, { run: assert.fail }),
      /Unsupported app|was not found in the Start Menu/,
    );
  }
});

const env = {
  ProgramFiles: "C:\\Program Files",
  "ProgramFiles(x86)": "C:\\Program Files (x86)",
  LOCALAPPDATA: "D:\\Profile",
  SystemRoot: "C:\\Windows",
  PATH: "C:\\Other",
};
function launch(file, args = []) {
  return (actual, argv, options) => {
    assert.equal(actual, file);
    assert.deepEqual(argv, args);
    assert.equal(options.shell, false);
    const child = new EventEmitter();
    child.unref = () => {};
    queueMicrotask(() => child.emit("spawn"));
    return child;
  };
}

test("Chrome remains a single known app on every desktop", () => {
  const names =
    tool.parameters.properties.steps.items.properties.text.description
      .split(": ")[1]
      .split(", ");
  assert.equal(names.filter((name) => name === "chrome").length, 1);
  for (const platform of ["win32", "darwin", "linux"])
    assert.deepEqual(local("Open Google Chrome", "en", platform), {
      action: "open",
      text: "chrome",
    });
});

for (const key of [
  "ProgramFiles",
  "ProgramW6432",
  "ProgramFiles(x86)",
  "LOCALAPPDATA",
]) {
  test("find Chrome outside PATH via " + key, async () => {
    const root = key === "LOCALAPPDATA" ? "D:\\Profile" : "C:\\Program Files";
    const file = root + "\\Google\\Chrome\\Application\\chrome.exe";
    const app = await openWindowsApp("chrome", {
      env: { [key]: root, PATH: "D:\\Tools" },
      exists: (candidate) => candidate === file,
      run: launch(file),
    });
    assert.equal(app, "chrome.exe");
  });
}

test("a missing Chrome install never launches a namesake from PATH", async () => {
  await assert.rejects(
    openWindowsApp("chrome", {
      env,
      exists: (candidate) => candidate === env.PATH + "\\chrome.exe",
      run: assert.fail,
    }),
    /Google Chrome was not found/,
  );
});

test("a system Chrome install takes precedence over a user copy", async () => {
  await openWindowsApp("chrome", {
    env,
    exists: () => true,
    run: launch(env.ProgramFiles + "\\Google\\Chrome\\Application\\chrome.exe"),
  });
});

test("Edge, Office and VS Code use fixed executable paths with no arguments", async () => {
  for (const [name, file] of [
    [
      "edge",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    ],
    [
      "word",
      "C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE",
    ],
    ["excel", "C:\\Program Files (x86)\\Microsoft Office\\Office16\\EXCEL.EXE"],
    ["vscode", "D:\\Profile\\Programs\\Microsoft VS Code\\Code.exe"],
    ["capcut", "D:\\Profile\\CapCut\\Apps\\CapCut.exe"],
    ["wps", "D:\\Profile\\Kingsoft\\WPS Office\\ksolaunch.exe"],
    ["vlc", "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe"],
    ["firefox", "C:\\Program Files\\Mozilla Firefox\\firefox.exe"],
    ["telegram", "D:\\Profile\\Telegram Desktop\\Telegram.exe"],
    ["3utools", "C:\\Program Files (x86)\\3uTools\\3uTools.exe"],
  ])
    assert.equal(
      await openWindowsApp(name, {
        env,
        exists: (path) => path === file,
        run: launch(file),
      }),
      file.split("\\").at(-1),
    );
});

test("Store apps require registration and launch only by their fixed identifier", async () => {
  const explorer = "C:\\Windows\\explorer.exe";
  for (const [name, id] of [
    ["whatsapp", "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"],
    ["teams", "MSTeams_8wekyb3d8bbwe!MSTeams"],
    ["netflix", "4DF9E0F8.Netflix_mcm4njqhnhss8!NetflixApp"],
  ]) {
    const exists = (path) => path === explorer;
    const app = await openWindowsApp(name, {
      env,
      exists,
      installed: (family) => family === id.split("!")[0],
      run: launch(explorer, ["shell:AppsFolder\\" + id]),
    });
    assert.equal(app, undefined);
    await assert.rejects(
      openWindowsApp(name, {
        env,
        exists,
        installed: () => false,
        run: assert.fail,
      }),
      /was not found/,
    );
  }
});

test("missing files and invalid install folders never fall back to PATH", async () => {
  for (const root of [
    "",
    "relative",
    "C:relative",
    "\\\\server\\share",
    "D:\\Apps\\..",
  ]) {
    await assert.rejects(
      openWindowsApp("edge", {
        env: { ProgramFiles: root, PATH: env.PATH },
        exists: assert.fail,
        run: assert.fail,
      }),
      /was not found/,
    );
  }
  await assert.rejects(
    openWindowsApp("word", { env, exists: () => false, run: assert.fail }),
    /was not found/,
  );
});

test("launch errors omit local paths and never try another program", async () => {
  for (const [name, label] of [
    ["vscode", "VS Code"],
    ["chrome", "Google Chrome"],
  ]) {
    let attempts = 0;
    await assert.rejects(
      openWindowsApp(name, {
        env,
        exists: (file) =>
          name === "vscode" || file.startsWith(env.LOCALAPPDATA + "\\"),
        run(file) {
          attempts++;
          const child = new EventEmitter();
          queueMicrotask(() =>
            child.emit("error", Error("spawn " + file + " EACCES")),
          );
          return child;
        },
      }),
      { message: "Could not open " + label + "." },
    );
    assert.equal(attempts, 1);
  }
});

test("package lookup errors omit system details", async () => {
  await assert.rejects(
    openWindowsApp("teams", {
      env,
      installed() {
        throw Error("private installation path");
      },
      run: assert.fail,
    }),
    { message: "Could not check whether Teams is installed." },
  );
});

test(
  "Windows can query a package without starting Explorer",
  {
    skip: process.platform !== "win32",
  },
  async () => {
    // No launch root, whether or not the package is registered.
    await assert.rejects(
      openWindowsApp("whatsapp", {
        env: {},
        exists: assert.fail,
        run: assert.fail,
      }),
      /was not found/,
    );
  },
);

const startEnv = {
  APPDATA: "D:\\Profile\\AppData\\Roaming",
  ProgramData: "C:\\ProgramData",
  SystemRoot: "C:\\Windows",
  PATH: "C:\\Other",
};
const userPrograms =
  "D:\\Profile\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs";
const commonPrograms =
  "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs";
const shortcutFiles = [
  userPrograms + "\\CapCut.lnk",
  commonPrograms + "\\Roblox\\Roblox Studio.lnk",
  commonPrograms + "\\Some Editor.lnk",
  userPrograms + "\\Uninstall Some Editor.lnk",
  userPrograms + "\\Startup\\Some Editor.lnk",
  "D:\\Profile\\Desktop\\Desktop App.lnk",
  "D:\\Profile\\Downloads\\evil.exe",
  userPrograms + "\\notes.txt",
];

test("any installed app resolves by exact Start Menu shortcut name", () => {
  for (const [name, label] of [
    ["roblox studio", "Roblox Studio"],
    ["RobloxStudio", "Roblox Studio"],
    ["some editor", "Some Editor"],
  ]) {
    const found = resolveStartMenuShortcut(name, {
      env: startEnv,
      shortcuts: shortcutFiles,
    });
    assert.equal(found.label, label);
    assert.equal(
      isWindowsAppName(name, { env: startEnv, shortcuts: shortcutFiles }),
      true,
    );
  }
});

test("Start Menu resolution rejects paths, scripts, uninstallers and non-matches", () => {
  for (const name of [
    "desktop app",
    "evil",
    "notes",
    "uninstall some editor",
    "some",
    "editor",
    "C:\\Apps\\Code.exe",
    "shell:AppsFolder\\other!App",
    "some editor /flag",
    "../some editor",
    "__proto__",
  ])
    assert.equal(
      resolveStartMenuShortcut(name, {
        env: startEnv,
        shortcuts: shortcutFiles,
      }),
      null,
      name,
    );
});

test("opening an unlisted app launches only its Start Menu shortcut", async () => {
  const file = commonPrograms + "\\Roblox\\Roblox Studio.lnk";
  const app = await openWindowsApp("roblox studio", {
    env: startEnv,
    shortcuts: shortcutFiles,
    exists: () => true,
    run: launch("C:\\Windows\\explorer.exe", [file]),
  });
  assert.equal(app, undefined);
  await assert.rejects(
    openWindowsApp("no such app", {
      env: startEnv,
      shortcuts: shortcutFiles,
      exists: () => true,
      run: assert.fail,
    }),
    /was not found in the Start Menu.*desktop or taskbar icon/,
  );
});

test("CapCut opens from spoken English and Roman Urdu variants", () => {
  for (const spoken of [
    "CapCut kholo",
    "capcut kholo",
    "cap cut kholo",
    "kholo CapCut",
    "CapCut open karo",
    "open CapCut",
    "open cap cut",
    "open CapCut desktop",
  ])
    assert.deepEqual(
      local(spoken, "en", "win32"),
      { action: "open", text: "capcut" },
      spoken,
    );
});

test("CapCut in a versioned Apps subfolder opens the newest version", async () => {
  const newest = "D:\\Profile\\CapCut\\Apps\\6.10.0\\CapCut.exe";
  const older = "D:\\Profile\\CapCut\\Apps\\6.5.0\\CapCut.exe";
  const app = await openWindowsApp("capcut", {
    env,
    exists: (file) => file === newest || file === older,
    list: (dir) => {
      assert.match(dir, /CapCut\\Apps$/);
      return [{ name: "6.5.0" }, { name: "6.10.0" }, { name: "not-a-version" }];
    },
    run: launch(newest),
  });
  assert.equal(app, "CapCut.exe");
});

test("a listed app missing from fixed paths falls back to its Start Menu shortcut", async () => {
  const file = userPrograms + "\\CapCut.lnk";
  const app = await openWindowsApp("capcut", {
    env: { ...env, ...startEnv },
    shortcuts: shortcutFiles,
    exists: (candidate) =>
      candidate === file || candidate === "C:\\Windows\\explorer.exe",
    list: () => [],
    run: launch("C:\\Windows\\explorer.exe", [file]),
  });
  assert.equal(app, undefined);
});
