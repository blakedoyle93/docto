# Shared brief (read first)
Goal: one self-contained HTML BOARD (no framework, inline CSS/JS) showing a visual OPTION for the living-doc viewer. Boards, not words.
Read: PRODUCT.md, docs/design/02-design-direction.md, docs/research/08-diagram-options.md (own SVG diagrams, chart record), examples/living-doc-research.md (real content, use it).
Load the impeccable skill (Skill tool, name impeccable) and follow new-work: pinned direction below, so skip the dice and the decision page. Read its craft-floor.md before writing UI. Do NOT run the detector until the end, once.
Anti-reference: docs/design/mocks/index.html (Blake: "AI slop"). Known faults: repeated border+tint+radius cards, 18 font sizes, 9 radii, 4 families, targets under 44px at 390, text under 12px, side-tab borders. Do not repeat. Max 6 sizes, 2 families, 2 radii.
Board must show, each as a real component with real content: 1 reading view, 2 lens switch (PO/Engineer/Visual), 3 highlight popup asking AI, 4 pending answer (queued, answered, not-covered), 5 diagram (flow, own SVG look) and a chart, 6 empty/loading/error, 7 dark theme. Light and dark both. 44px touch targets at 390. Reduced motion respected.
Use Mobbin MCP (mcp__plugin_mobbin_mobbin__search_screens) for 3 to 5 references, plus one non-software reference for your world; add a small reference strip to the board with one line each.
Output: docs/design/options/<letter>.html plus render shots <letter>-390.png and <letter>-1440.png (playwright, light and dark: <letter>-390-dark.png). Open each PNG once to verify. Max two screenshot rounds.
Report in under 120 words: what the world is, one risk, file paths. Write no other files.
