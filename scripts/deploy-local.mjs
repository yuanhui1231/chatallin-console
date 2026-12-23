import { randomUUID } from "node:crypto";
import { lstat, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

async function replaceFile(path, data) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function readPage(folder) {
  for (const dir of [folder, join(folder, "assets")]) {
    if (!(await lstat(dir)).isDirectory()) throw new Error("管理台目录不能是链接。");
  }
  const file = join(folder, "index.html");
  if (!(await lstat(file)).isFile()) throw new Error("缺少管理台入口文件。");
  const page = new JSDOM(await readFile(file, "utf8"));
  if (page.window.document.title !== "ChatAllIn Console") throw new Error("未识别到 ChatAllIn 管理台。");
  return page;
}

// Only refresh an existing unified installation. Keep old hashed files for open tabs.
export async function publishConsole(source, target) {
  const page = await readPage(source);
  const next = page.window.document;
  const current = (await readPage(target)).window.document;
  if (current.querySelector('meta[name="chatallin-model-source"]')?.content !== "routing") {
    throw new Error("目标目录未启用统一模型管理，已取消发布。");
  }
  const url = new URL(current.querySelector('meta[name="chatallin-workbench-url"]')?.content);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash || url.search) {
    throw new Error("工作台地址无效，已取消发布。");
  }
  next.querySelectorAll('meta[name^="chatallin-workbench-"],meta[name="chatallin-model-source"]').forEach((tag) => tag.remove());
  for (const [name, content] of [["chatallin-model-source", "routing"], ["chatallin-workbench-url", url.href]]) {
    next.head.append(Object.assign(next.createElement("meta"), { name, content }));
  }
  const files = new Set(["console.svg"]);
  for (const file of await readdir(join(source, "assets"))) files.add(`assets/${file}`);
  const entries = [...next.querySelectorAll('script[type="module"][src],link[rel="stylesheet"][href]')];
  if (!next.querySelector('script[type="module"][src]') || entries.some((entry) => !files.has((entry.src || entry.href).replace(/^\//, "")))) {
    throw new Error("构建产物不完整，已取消发布。");
  }
  for (const file of files) {
    if (!(await lstat(join(source, file))).isFile()) throw new Error("构建资源必须是普通文件。");
  }
  for (const file of files) await replaceFile(join(target, file), await readFile(join(source, file)));
  await replaceFile(join(target, "index.html"), page.serialize());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) throw new Error("请指定已启用统一模型管理的控制台静态目录。");
  await publishConsole(resolve("dist"), resolve(process.argv[2]));
  console.log("管理台已更新，保留了原工作台地址和统一模型目录。");
}
