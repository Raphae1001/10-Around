import { describe, expect, it } from "vitest";
import { initialsFor } from "@/lib/initials";

describe("initialsFor", () => {
  it("uses first + last name", () => {
    expect(initialsFor("john", "doe")).toBe("JD");
    expect(initialsFor("  Raphaël ", " Kalfon ")).toBe("RK");
  });

  it("uses one letter with only a first name", () => {
    expect(initialsFor("Moshe", null)).toBe("M");
    expect(initialsFor("Moshe", "  ")).toBe("M");
  });

  it("falls back to the display name, then empty", () => {
    expect(initialsFor(null, null, "david ben ami")).toBe("DB");
    expect(initialsFor("", "", "")).toBe("");
    expect(initialsFor()).toBe("");
  });

  it("handles Hebrew", () => {
    expect(initialsFor("משה", "כהן")).toBe("מכ");
  });
});
