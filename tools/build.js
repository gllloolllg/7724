import { build } from "esbuild";
import fs from "node:fs";
import { createHash } from "node:crypto";
const stages = JSON.parse(fs.readFileSync("data/articles.json"));
fs.mkdirSync("docs/articles", { recursive: true });
for (const stage of stages)
  fs.writeFileSync(
    "docs/articles/" + stage.rev + ".json",
    JSON.stringify(stage),
  );
await build({
  entryPoints: ["src/game.js"],
  outfile: "docs/game.js",
  bundle: true,
  minify: true,
  format: "esm",
  legalComments: "linked",
  plugins: [
    {
      name: "index",
      setup(b) {
        b.onLoad({ filter: /articles\.json$/ }, () => ({
          loader: "json",
          contents: JSON.stringify(
            stages.map(({ rev, title, genre }) => ({ rev, title, genre })),
          ),
        }));
      },
    },
  ],
});
const hash = createHash("sha256");
for (const f of [
  "game.js",
  "index.html",
  "style.css",
  "manifest.webmanifest",
  "icon-512.png",
  "logo.svg",
])
  hash.update(fs.readFileSync("docs/" + f));
const sw = fs
  .readFileSync("src/sw.js", "utf8")
  .replace("VERSION", hash.digest("hex").slice(0, 16));
fs.writeFileSync("docs/sw.js", sw);
console.log(stages.length + " articles built");
fs.writeFileSync(
  "data/SOURCES.md",
  "# 日本語版Wikipediaの各記事の投稿者による原文（抜粋・改変）\n\n[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)\n\n" +
    stages
      .map(
        (a) =>
          `- [${a.title}](https://ja.wikipedia.org/w/index.php?oldid=${a.rev}) ・ [履歴](https://ja.wikipedia.org/w/index.php?title=${encodeURIComponent(a.title)}&action=history)`,
      )
      .join("\n") +
    "\n",
);
fs.copyFileSync("data/UNICODE-LICENSE.txt", "docs/UNICODE-LICENSE.txt");
