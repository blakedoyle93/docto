// The diagram check that add diagram and set use (kept from the removed ask service tests).
import { describe, it, expect } from "vitest";
import { validateDiagram } from "../src/answer.js";

const FLOW = "flowchart LR\n  A[Reader] --> B[Viewer]\n  B --> C[Store]";

describe("validateDiagram", () => {
  it.each([
    [FLOW, null],
    ["sequenceDiagram\n  participant R as Reader\n  R->>V: ask\n  V-->>R: reply", null],
    ["flowchart TD\n  subgraph G[Group]\n    A --> B\n  end", null],
  ])("accepts valid text", (src, want) => expect(validateDiagram(src)).toBe(want));

  it.each([
    ["", "empty"],
    ["```mermaid\nflowchart LR\nA-->B\n```", "code fences"],
    ["pie title x", "start with"],
    ["flowchart LR\n  A[x --> B", "line 2"],
    ["flowchart LR\n  A", "no edges"],
    ["flowchart LR\n  A --> B\n  click A callback", "click"],
    ["flowchart LR\n  subgraph G\n  A --> B", "end"],
    ["sequenceDiagram\n  participant R", "no messages"],
  ])("rejects %j", (src, why) => expect(validateDiagram(src)).toContain(why));
});
