import { describe, expect, it } from "vitest";

import {
  emptyMembersFile,
  setMemberAvatarUrl,
  setMemberBio,
  setMemberDisplayName,
  upsertMember,
  validateBio,
  validateDisplayName,
  validateImageUrl,
} from "./profile-members";

describe("profile-members", () => {
  it("accepts a valid username and rejects junk", () => {
    expect(validateDisplayName("Pat Jay")).toBe("Pat Jay");
    expect(() => validateDisplayName("x")).toThrow(/2–24/);
    expect(() => validateDisplayName("no/slash")).toThrow(/letters/);
  });

  it("clamps bio and rejects overlong text", () => {
    expect(validateBio("  hello\n\nworld  ")).toBe("hello\n\nworld");
    expect(() => validateBio("x".repeat(281))).toThrow(/280/);
  });

  it("requires https avatars", () => {
    expect(validateImageUrl("https://cdn.example/a.png")).toBe(
      "https://cdn.example/a.png",
    );
    expect(() => validateImageUrl("http://cdn.example/a.png")).toThrow(/https/);
    expect(() =>
      validateImageUrl("https://cdn.example/a.png\r\nX-Injected: 1"),
    ).toThrow(/control characters/);
    expect(validateImageUrl("")).toBe("");
  });

  it("writes username, bio, and avatar onto a member row", () => {
    const email = "member@example.com";
    let file = upsertMember(emptyMembersFile(), { email });
    file = setMemberDisplayName(file, email, "Pat");
    file = setMemberBio(file, email, "Lifts and codes.");
    file = setMemberAvatarUrl(file, email, "https://cdn.example/a.png");
    expect(file.members[0]).toMatchObject({
      email,
      display_name: "Pat",
      bio: "Lifts and codes.",
      avatar_url: "https://cdn.example/a.png",
    });
  });

  it("rejects a duplicate public handle", () => {
    let file = upsertMember(emptyMembersFile(), {
      email: "a@example.com",
      display_name: "Pat",
    });
    file = upsertMember(file, { email: "b@example.com" });
    expect(() => setMemberDisplayName(file, "b@example.com", "Pat")).toThrow(
      /already taken/,
    );
  });
});
