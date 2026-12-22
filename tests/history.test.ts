import { describe, expect, it, vi } from "vitest";
import { History } from "../src/ui/history.ts";

describe("desfazer", () => {
  it("devolve do mais novo para o mais antigo e respeita o limite", () => {
    const history = new History(undefined, 2);
    for (const state of ["a", "b", "c"]) history.record(state);
    expect([history.undo(), history.undo(), history.undo()]).toEqual(["c", "b", undefined]);
    expect(history.canUndo).toBe(false);
  });

  it("avisa a cada alteração, e não quando não há o que desfazer", () => {
    const changed = vi.fn();
    const history = new History(changed);
    history.undo();
    expect(changed).not.toHaveBeenCalled();
    history.record("a");
    history.undo();
    expect(changed).toHaveBeenCalledTimes(2);
  });
});
