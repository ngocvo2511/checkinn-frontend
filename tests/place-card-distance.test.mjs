import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const source = fs.readFileSync(new URL("../components/PlaceCard.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const componentModule = { exports: {} };
const mocks = {
  "@/lib/community/flag": { COMMUNITY_ENABLED: false },
  "@/components/PlaceImage": { __esModule: true, default: ({ src, alt }) => React.createElement("img", { src, alt }) },
};
const componentRequire = (id) => mocks[id] ?? require(id);
vm.runInNewContext(compiled, { require: componentRequire, module: componentModule, exports: componentModule.exports });
const PlaceCard = componentModule.exports.default;
const place = { id: "place", name: "Fixture", category: "CAFE", latitude: 10, longitude: 106, distanceKm: 2.5, estimatedTravelTimeMinutes: 7 };
for (const [label, props, expected] of [["default preserves distance", {}, true], ["explicit true shows distance", { showDistance: true }, true], ["false hides distance", { showDistance: false }, false]]) {
  test(label, () => {
    const html = renderToStaticMarkup(React.createElement(PlaceCard, { place, onSelect() {}, ...props }));
    assert.equal(html.includes("2.5 km"), expected);
    assert.equal(html.includes("7 phút"), expected);
    assert.ok(html.includes("Fixture"));
    assert.ok(html.includes("https://www.google.com/maps/dir/"));
  });
}

test("labels the distance as estimated when routing was unavailable", () => {
  const render = (extra) => renderToStaticMarkup(React.createElement(PlaceCard, { place: { ...place, ...extra }, onSelect() {} }));
  assert.ok(render({ distanceEstimated: true }).includes("km ước tính"));
  assert.ok(render({ distanceEstimated: false }).includes("km đường bộ"));
});
