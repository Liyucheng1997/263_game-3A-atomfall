/**
 * Screen geometry, in canvas pixels.
 *
 * Lives in its own module because both the controller and every screen need it
 * at module-evaluation time, and importing it from the controller would close
 * a cycle (controller -> screens -> controller) that leaves `LAYOUT` in the TDZ
 * when the first screen's top-level constants are computed.
 */
export const LAYOUT = {
  W: 1024,
  H: 768,
  // Every value below is inset for the tube's curvature: the shader's barrel
  // term pushes roughly the outer 8% of each edge off the visible raster, so
  // anything laid out to the canvas edge simply is not there on the device.
  // Curvature safe area, measured rather than guessed: at uCurve 0.062 the
  // barrel term pushes 1/(1+0.062) of each axis off the raster at the edge
  // midpoints — about 6% — and more at the corners. Anything inside 6% of a
  // canvas edge is simply not on the device, so these carry ~7% of margin.
  tabY: 50,          // top-level tab row baseline
  ruleY: 98,         // heavy rule under the tabs
  subY: 110,         // sub-tab row
  subRuleY: 138,
  bodyY: 150,        // content area top
  bodyH: 470,
  footRuleY: 636,
  footY: 648,
  padX: 72,
};
