import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { buildPageMetadata, DEFAULT_DESCRIPTION, SITE_ICON_URL, SITE_NAME } from "./metadata";

test("AIRA page and share titles use one consistent brand", () => {
  const page = buildPageMetadata({ title: "Master Plan", description: "Explore AIRA residences." });
  assert.deepEqual(page.title, { absolute: "Master Plan | AIRA by Ranav" });
  assert.equal(page.openGraph?.title, "Master Plan | AIRA by Ranav");
  assert.equal(page.openGraph?.siteName, SITE_NAME);
  assert.equal(page.twitter?.title, "Master Plan | AIRA by Ranav");
  assert.doesNotMatch(JSON.stringify(page), /tula|whispers of trees/i);
});

test("homepage avoids duplicate branding and uses the supplied Ranav Group icon", () => {
  const home = buildPageMetadata({ title: SITE_NAME, description: DEFAULT_DESCRIPTION });
  assert.deepEqual(home.title, { absolute: "AIRA by Ranav" });
  assert.match(DEFAULT_DESCRIPTION, /AIRA by Ranav/);
  assert.equal(SITE_ICON_URL, "/Ranav%20Group%20Logo%20Fev%20Icon.png");
  assert(existsSync(path.join(process.cwd(), "public", decodeURIComponent(SITE_ICON_URL))));
});

test("metadata preserves keywords and private-page indexing restrictions", () => {
  const robots = { index: false, follow: false, nocache: true };
  const keywords = ["AIRA residences"];
  const page = buildPageMetadata({ title: "Admin Login", description: "AIRA administration.", robots, keywords });
  assert.deepEqual(page.robots, robots);
  assert.deepEqual(page.keywords, keywords);
});

test("every route metadata declaration is free of legacy branding", () => {
  let checked = 0;
  function visitDirectory(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) visitDirectory(filename);
      else if (/\.[jt]sx?$/.test(entry.name)) {
        const source = ts.createSourceFile(filename, readFileSync(filename, "utf8"), ts.ScriptTarget.Latest, true);
        function visit(node: ts.Node) {
          if (ts.isVariableDeclaration(node) && node.name.getText(source) === "metadata") {
            assert.doesNotMatch(node.getText(source), /tula|whispers of trees/i, filename);
            checked++;
          }
          ts.forEachChild(node, visit);
        }
        visit(source);
      }
    }
  }
  visitDirectory(path.join(process.cwd(), "app"));
  assert(checked >= 20, "All public, private and preview route declarations are audited");
});
