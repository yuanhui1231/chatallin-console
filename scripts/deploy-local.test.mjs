import { afterEach, beforeEach, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initializeConsole, publishConsole } from "./deploy-local.mjs";

let base, source, target;
const title = "<title>ChatAllIn Console</title>";
const page = `<!doctype html><head>${title}<script type="module" src="/assets/new.js"></script></head><div id="root"></div>`;
const deployed = `<head>${title}<meta name="chatallin-model-source" content="routing">
  <meta name="chatallin-workbench-url" content="http://127.0.0.1:5197/">
  <meta name="chatallin-workbench-console-url" content="http://example.invalid/">
  <script src="/assets/previous.js"></script></head>`;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "console-publish-"));
  source = join(base, "build");
  target = join(base, "web");
  for (const folder of [source, target]) await mkdir(join(folder, "assets"), { recursive: true });
  await writeFile(join(source, "index.html"), page);
  await writeFile(join(source, "assets/new.js"), "new");
  await writeFile(join(source, "console.svg"), "icon");
  await writeFile(join(target, "assets/previous.js"), "previous");
  await writeFile(join(target, "index.html"), deployed);
});

afterEach(() => rm(base, { force: true, recursive: true }));

it("publishes in place, keeping only the shared catalog and workbench settings", async () => {
  await publishConsole(source, target);
  await publishConsole(source, target);
  const html = await readFile(join(target, "index.html"), "utf8");
  expect(html.match(/name="chatallin-model-source" content="routing"/g)).toHaveLength(1);
  expect(html).toContain('name="chatallin-workbench-url" content="http://127.0.0.1:5197/"');
  expect(html).toContain("/assets/new.js");
  expect(html).not.toMatch(/workbench-console-url|previous\.js/);
  expect(await readFile(join(target, "assets/new.js"), "utf8")).toBe("new");
  expect(await readFile(join(target, "assets/previous.js"), "utf8")).toBe("previous");
  expect(await readFile(join(target, "console.svg"), "utf8")).toBe("icon");
  expect(await readFile(join(source, "index.html"), "utf8")).toBe(page);
});

it.each([page, deployed.replace("routing", "legacy"), deployed.replace("127.0.0.1", "user@example.invalid")])(
  "leaves unrelated sites and invalid deployments untouched",
  async (html) => {
    await writeFile(join(target, "index.html"), html);
    await expect(publishConsole(source, target)).rejects.toThrow();
    expect(await readFile(join(target, "index.html"), "utf8")).toBe(html);
    await expect(readFile(join(target, "assets/new.js"))).rejects.toMatchObject({ code: "ENOENT" });
  },
);

it("does not replace the active index when a build entry is missing", async () => {
  await rm(join(source, "assets/new.js"));
  await expect(publishConsole(source, target)).rejects.toThrow();
  expect(await readFile(join(target, "index.html"), "utf8")).toBe(deployed);
});

it("refuses a linked assets directory", async () => {
  const other = join(base, "other");
  await mkdir(other);
  await rm(join(target, "assets"), { recursive: true });
  await symlink(other, join(target, "assets"), "dir");
  await expect(publishConsole(source, target)).rejects.toThrow();
  await expect(readFile(join(other, "new.js"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(join(target, "index.html"), "utf8")).toBe(deployed);
});

it("can initialize a fresh build and update it without copying metadata by hand", async () => {
  const fresh = join(base, "fresh");
  await initializeConsole(source, fresh, "https://work.example/work");
  await publishConsole(source, fresh);
  const html = await readFile(join(fresh, "index.html"), "utf8");
  expect(html.match(/name="chatallin-model-source" content="routing"/g)).toHaveLength(1);
  expect(html.match(/name="chatallin-workbench-url" content="https:\/\/work\.example\/work"/g)).toHaveLength(1);
  expect(await readFile(join(fresh, "assets/new.js"), "utf8")).toBe("new");
  expect(await readFile(join(source, "index.html"), "utf8")).toBe(page);
});

it.each(["file:///tmp/file", "https://user@work.example", "https://work.example/?token=test", "https://work.example/#page", ""])(
  "does not create a site with an invalid workbench address %s",
  async (url) => {
    const fresh = join(base, "fresh");
    await expect(initializeConsole(source, fresh, url)).rejects.toThrow();
    await expect(readFile(join(fresh, "index.html"))).rejects.toMatchObject({ code: "ENOENT" });
  },
);

it("never overwrites another deployment or publishes part of a broken first build", async () => {
  await expect(initializeConsole(source, target, "https://other.example/")).rejects.toThrow();
  expect(await readFile(join(target, "index.html"), "utf8")).toBe(deployed);
  await rm(join(source, "assets/new.js"));
  const fresh = join(base, "fresh");
  await expect(initializeConsole(source, fresh, "https://work.example/")).rejects.toThrow();
  await expect(readFile(join(fresh, "index.html"))).rejects.toMatchObject({ code: "ENOENT" });
});
