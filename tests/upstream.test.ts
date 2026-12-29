import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { duringBuild, nullIfNotFound, UpstreamError } from "@/lib/upstream";
import { parseMediaId } from "@/lib/utils";

describe("nullIfNotFound", () => {
  test("only a 404 means the title doesn't exist", () => {
    expect(nullIfNotFound(new UpstreamError("TMDB", 404))).toBeNull();
  });

  test.each([401, 429, 500, 503])("a %d is rethrown", (status) => {
    const error = new UpstreamError("AniList", status);
    expect(() => nullIfNotFound(error)).toThrow(error);
  });

  test("so is a network failure", () => {
    const error = new TypeError("fetch failed");
    expect(() => nullIfNotFound(error)).toThrow(error);
  });
});

describe("duringBuild", () => {
  const { NEXT_PHASE } = process.env;
  afterEach(() => {
    if (NEXT_PHASE === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = NEXT_PHASE;
  });

  test("falls back in a build, and rethrows once the site is running", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const error = new UpstreamError("AniList", 503);
    process.env.NEXT_PHASE = "phase-production-build";
    expect(duringBuild("fallback")(error)).toBe("fallback");
    process.env.NEXT_PHASE = "phase-production-server";
    expect(() => duringBuild("fallback")(error)).toThrow(error);
    warn.mockRestore();
  });
});

describe("parseMediaId", () => {
  test("accepts the ids TMDB and AniList use", () => {
    expect(parseMediaId("438631")).toBe(438631);
    expect(parseMediaId("2147483647")).toBe(2147483647);
  });

  test.each(["", "0", "-1", "1.5", "1e3", "abc", "2147483648", "99999999999"])("rejects %p", (value) => {
    expect(parseMediaId(value)).toBeNull();
  });
});
