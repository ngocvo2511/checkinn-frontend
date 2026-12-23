import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const source = fs.readFileSync(new URL("../components/PlaceDescription.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const componentModule = { exports: {} };
vm.runInNewContext(compiled, { require, module: componentModule, exports: componentModule.exports, URL });
const render = (place) => renderToStaticMarkup(React.createElement(componentModule.exports.default, { place }));

test("wiki excerpts name the source and carry the share-alike license", () => {
  const html = render({ description: "Text", descriptionLang: "en", descriptionUrl: "https://en.wikivoyage.org/wiki/Da_Nang" });
  assert.ok(html.includes("Wikivoyage (tiếng Anh)"));
  assert.ok(html.includes("CC BY-SA 4.0"));
});
test("a restaurant website excerpt is credited to the site without claiming an open license", () => {
  const html = render({ description: "Text", descriptionLang: "vi", descriptionUrl: "https://www.quan.example/" });
  assert.ok(html.includes("quan.example"));
  assert.ok(!html.includes("CC BY-SA"));
});
test("a summary generated from map data is not presented as an excerpt", () => {
  const html = render({ description: "Text", descriptionLang: "vi", descriptionUrl: "https://www.openstreetmap.org/node/1" });
  assert.ok(html.includes("Tổng hợp từ dữ liệu"));
  assert.ok(html.includes("OpenStreetMap"));
  assert.ok(html.includes("ODbL"));
  assert.ok(!html.includes("Trích từ"));
  assert.ok(!html.includes("CC BY-SA"));
});
test("nothing is shown without a usable source link", () => {
  assert.equal(render({ description: "Text", descriptionUrl: "javascript:alert(1)" }), "");
  assert.equal(render({ description: "Text", descriptionUrl: null }), "");
});
