// AC-5: warning polygons and range rings still show on the radar at every size.
const { test, expect } = require('../support/fixtures');
const { waitForApp } = require('../support/helpers');

const polygonAlert = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [[[-96.85, 32.90], [-96.65, 32.90], [-96.65, 33.02], [-96.85, 33.02], [-96.85, 32.90]]] },
    properties: { event: 'Severe Thunderstorm Warning', areaDesc: 'Dallas, TX; Collin, TX', headline: 'Test polygon', expires: new Date(Date.now() + 3600e3).toISOString() },
  }],
};

test('AC-5: polygons and range rings are drawn on the map', async ({ page }) => {
  await page.route(/api\.weather\.gov\/alerts\/active\?area=TX/, r => r.fulfill({ contentType: 'application/geo+json', body: JSON.stringify(polygonAlert) }));
  await page.goto('/index.html');
  await waitForApp(page);
  await page.waitForFunction(() => activePolygonCount > 0, null, { timeout: 15_000 });
  const state = await page.evaluate(() => ({
    rings: map.hasLayer(rangeRingsGroup),
    polygons: map.hasLayer(nwsPolygonGroup),
    polygonCount: activePolygonCount,
    drawnPaths: document.querySelectorAll('#radarMap path.leaflet-interactive, #radarMap path').length,
  }));
  expect(state.rings).toBe(true);
  expect(state.polygons).toBe(true);
  expect(state.polygonCount).toBe(1);
  expect(state.drawnPaths).toBeGreaterThan(3);             // 3 rings + the polygon
  await expect(page.locator('#polyToggleBtn')).toHaveText(/POLYGONS: ON \(1\)/);
});
