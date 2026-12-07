import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const id = z.string().regex(/^[a-z][a-z0-9_-]*$/);
const text = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const audienceList = z.array(id).nonempty().optional();

const definition = z.strictObject({
  title: text,
  audiences: z.record(id, text),
  screens: z.record(id, z.strictObject({
    name: text,
    path: text.optional(),
    audiences: audienceList,
    figmaUrl: text.pipe(z.url({ protocol: /^https$/, normalize: true })).optional(),
  })),
  external: z.record(id, text).default({}),
  transitions: z.array(z.strictObject({
    from: id,
    to: id,
    via: text,
    when: text.optional(),
    audiences: audienceList,
  })),
});

type Definition = z.infer<typeof definition>;

function validateReferences(data: Definition) {
  const screens = Object.keys(data.screens);
  const external = Object.keys(data.external);
  const nodes = new Set([...screens, ...external]);
  const audiences = new Set(Object.keys(data.audiences));

  if (screens.length === 0) throw new Error("screens に画面を1つ以上登録してください。");
  if (audiences.has("all")) throw new Error("audiences の all は全体図用に予約済みです。");
  if (nodes.size !== screens.length + external.length) {
    throw new Error("screens と external で同じIDを使っています。");
  }

  const scopes = [
    ...Object.entries(data.screens).map(([key, screen]) => [key, screen.audiences] as const),
    ...data.transitions.map((edge) => [`${edge.from} → ${edge.to}`, edge.audiences] as const),
  ];
  for (const [location, scope] of scopes) {
    for (const audience of scope ?? []) {
      if (!audiences.has(audience)) throw new Error(`${location} の対象 ${audience} が未定義です。`);
    }
  }
  for (const { from, to } of data.transitions) {
    if (!nodes.has(from) || !nodes.has(to)) throw new Error(`${from} → ${to} に未定義のIDがあります。`);
  }
}

function view(data: Definition, audience?: string) {
  const includes = (scope?: string[]) => audience === undefined || scope === undefined || scope.includes(audience);
  const screens = Object.entries(data.screens).filter(([, screen]) => includes(screen.audiences));
  const available = new Set([...screens.map(([key]) => key), ...Object.keys(data.external)]);
  const edges = data.transitions.filter((edge) =>
    includes(edge.audiences) && available.has(edge.from) && available.has(edge.to)
  );
  const connected = new Set(edges.flatMap(({ from, to }) => [from, to]));
  const external = Object.entries(data.external).filter(([key]) => connected.has(key));
  return { screens, edges, external };
}

const mermaidText = (value: string) => value.replace(/[<>&"|`#]/g, (char) => `#${char.charCodeAt(0)};`);
const md = (value: string) => value.replace(/[\\<>&*_[\]`|~]/g, "\\$&");

function diagram({ screens, edges, external }: ReturnType<typeof view>) {
  const node = (key: string) => `n_${key}`;
  return [
    "---",
    "config:",
    "  htmlLabels: false",
    "  themeCSS: '.edgeLabel rect { fill: white !important; opacity: 1 !important; }'",
    "  flowchart:",
    "    wrappingWidth: 250",
    "---",
    "flowchart TB",
    ...screens.map(([key, screen]) => `  ${node(key)}["${mermaidText(screen.name)}"]`),
    ...external.map(([key, name]) => `  ${node(key)}(["${mermaidText(name)}"])`),
    ...edges.map(({ from, to, via, when }) => {
      const label = when ? `${via}（${when}）` : via;
      return `  ${node(from)} -->|"${mermaidText(label)}"| ${node(to)}`;
    }),
    ...(screens.length === 0 && external.length === 0 ? ['  empty["対象の画面なし"]'] : []),
    "",
  ].join("\n");
}

function markdown(title: string, screens: ReturnType<typeof view>["screens"], audiences: Definition["audiences"], mermaid: string) {
  const showFigma = screens.some(([, screen]) => screen.figmaUrl !== undefined);
  const columns = ["画面ID", "画面名", "パス", "対象"];
  if (showFigma) columns.push("Figma");

  const rows = screens.map(([key, { name, path, audiences: scope, figmaUrl }]) => {
    const targets = scope?.map((audience) => audiences[audience]).join("、") ?? "共通";
    const cells = [key, name, path ?? "—", targets].map(md);
    if (showFigma) {
      cells.push(figmaUrl ? `[Figmaで開く](<${figmaUrl.replaceAll("|", "%7C")}>)` : "—");
    }
    return cells;
  });
  const table = [columns, columns.map(() => "---"), ...rows]
    .map((row) => `| ${row.join(" | ")} |`).join("\n");
  const fence = "```";
  return `# ${md(title)}\n\n## 画面一覧\n\n${table}\n\n## 画面遷移図\n\n${fence}mermaid\n${mermaid}${fence}\n`;
}

const root = import.meta.dirname;
const input = process.argv[2] ?? join(root, ".agents/skills/create-screen-flow/examples/case-portal.yaml");
const data = definition.parse(parse(readFileSync(input, "utf8")));
validateReferences(data);

const views = { all: "全体", ...data.audiences };

const output = join(root, "dist");
const staging = mkdtempSync(join(root, ".screen-flow-"));
const generated = join(staging, "generated");
const previous = join(staging, "previous");

try {
  mkdirSync(generated);
  for (const [key, label] of Object.entries(views)) {
    const current = view(data, key === "all" ? undefined : key);
    const title = `${data.title} — ${label}`;
    const mermaid = diagram(current);
    writeFileSync(join(generated, `${key}.mmd`), mermaid);
    writeFileSync(join(generated, `${key}.md`), markdown(title, current.screens, data.audiences, mermaid));
  }

  if (existsSync(output)) renameSync(output, previous);
  try {
    renameSync(generated, output);
  } catch (error) {
    if (existsSync(previous) && !existsSync(output)) renameSync(previous, output);
    throw error;
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}

console.log(`${Object.keys(views).length} 件の画面一覧と遷移図を生成しました → ${join(output, "all.md")}`);
