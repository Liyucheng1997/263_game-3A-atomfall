# ATOMFALL — AAA visual review rubric

The reviewer's job is to be **useless as a cheerleader and valuable as an enemy.**
Assume the work is not good enough and go looking for the reason.

## A note on what "side-by-side" can and cannot mean here

The reviewer cannot pull real Fallout screenshots into this environment as images
— there is no asset pipeline for that and copying game frames in isn't something
this project does. So the comparison is run the honest way:

1. The reviewer looks at our capture with fresh eyes and writes down what it
   looks like **before** thinking about Fallout at all.
2. The reviewer then writes, from their own knowledge of Fallout 3 / New Vegas /
   4 / 76, a specific description of what the equivalent frame looks like in
   those games — not "it looks good", but *"the ground has three visibly
   different surface types within 10m, the horizon sits low, there is a readable
   silhouette on it, shadows are long and hard, and the mid-tones are pushed
   green-grey"*.
3. The reviewer diffs those two descriptions and reports every gap.

A verdict of "ours looks better" is only credible if the reviewer named at least
three concrete things Fallout does that ours also does. Vague praise is a failed
review and should be redone.

---

## Scoring

Each shot is scored 0-10 on each axis below. **Any axis under 7 fails the
shot. Any failed shot fails the round.** Report the lowest scores first.

### 1. Lighting and atmosphere
- Single dominant key light with a clear direction? Or flat ambient soup?
- Are shadows present, hard-edged, and long? Do they ground objects to the floor?
- Aerial perspective: does distance desaturate and lift toward the sky colour,
  or does it just fade into a fog wall?
- Is there any light *volume* — shafts, haze, dust in the beam?
- Contrast: are blacks actually black without crushing, and highlights rolled
  off rather than clipped to white?

### 2. Surface and material quality
- Does every surface have roughness variation that tells you what happened to
  it, or is everything uniformly matte/glossy?
- Visible texture tiling? Any repeated feature you can spot twice in one frame
  is a fail.
- Is texel density consistent between large and small objects?
- Do normal maps actually catch the light, or is the surface visually flat?
- Is there dirt in the crevices and wear on the edges — cavity and edge
  detection reading correctly?

### 3. Composition and world-building
- Is there a readable landmark or focal point?
- Foreground / midground / background separation, or is everything at one depth?
- Does the frame tell you something about what happened here?
- Scale legibility: can you tell how big things are?
- Is there anything in frame that is obviously a programmer primitive?

### 4. Silhouette and form
- Would you recognise every object in frame from its outline alone?
- Do shapes read as 1950s atompunk — curves, fins, rivets, bulbous forms — or
  as generic sci-fi/modern?
- Any naked boxes, cylinders or spheres with no bevel or detail?

### 5. Colour
- Does the palette hold together, or is it a fruit salad?
- Is saturation restrained everywhere **except** the phosphor green accent?
- Any banding in gradients, especially the sky?
- Does it look graded, or does it look like an orange filter was dropped on top?

### 6. Technical hygiene
- Aliasing on silhouettes and high-frequency detail?
- Z-fighting, shadow acne, peter-panning, light leaks?
- Popping, cracks at LOD seams, missing backfaces?
- Draw calls and triangle counts inside the budget in CONTRACTS §6?
- Console errors? Any error at all is an automatic round failure.

### 7. UI-specific (Pip-Boy, HUD, VATS, dialogue, terminal)
- Does it read as a **physical CRT** — curvature, scanlines, phosphor bleed,
  persistence — or as a webpage with a green tint?
- Typography: period-correct face, consistent type scale, consistent margins?
- Does the screen's light spill onto surrounding geometry?
- Is state change animated with weight, or does it snap?
- Is the information hierarchy legible in a 200ms glance?

### 8. Character and motion (for entity/combat shots)
- Believable proportions and weight, or floaty mannequins?
- Do feet plant on the ground?
- Is the pose alive — weight on one leg, asymmetry — or symmetric and stiff?
- Is the archetype identifiable from silhouette at distance?

---

## Automatic failures

Report these first and loudly; they invalidate the round regardless of scores.

- Any console error in `report.json`.
- A black, blank, or single-colour frame.
- Missing service that should be online (check `report.json` → `services`).
- Draw calls over budget or triangles over budget.
- Any surface with an obviously repeating texture.
- Untextured default-grey material anywhere in frame.
- Text rendered in a browser default font.

---

## Output format the reviewer must produce

```
ROUND N VERDICT: PASS / FAIL

AUTOMATIC FAILURES
  - ...

PER SHOT
  01-opening-vista .......... FAIL (composition 4, materials 6)
      What I see: <describe the actual image, plainly>
      What Fallout does here: <specific, concrete>
      The gap: <the delta>
      Fix, in priority order:
        1. <actionable, names the owning module>
        2. ...

BLIND COMPARISON CALL
  For each shot, which looks better — ours or the equivalent Fallout frame —
  and the three concrete reasons why.

TOP 5 FIXES ACROSS THE WHOLE ROUND, ranked by visual impact per unit of work,
each tagged with the owning agent (ART / RENDER / WORLD / ENTITIES / COMBAT /
VATS / PIPBOY / HUD / STORY / DIALOGUE / AUDIO).
```

Be specific enough that the owning agent can act without asking a follow-up
question. "Make it look better" is a wasted review. "The terrain splat blends
linearly, so dirt and gravel cross-dissolve into a muddy band about 2m wide
around every slope change — switch to height-map-based blending with a sharp
`smoothstep` on the layer heightmaps" is a review that earns its cost.
