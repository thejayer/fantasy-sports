import { describe, expect, it } from "vitest";

import {
  assertCanActAsTeam,
  assertCanControlAuction,
  assertCanFinalizeAuction,
  BIO_MAX,
  bioCharCount,
  canAccessAdmin,
  clampBioInput,
  effectiveAllowlist,
  emptyMembersFile,
  golfActingScope,
  findMemberByHandle,
  memberDisplayNameMap,
  memberHandleMap,
  memberImageMap,
  memberProfileHandle,
  normalizeEmail,
  removeMember,
  resolveMemberDisplayName,
  setMemberBio,
  setMemberDisplayName,
  setMemberImageUrl,
  setMemberTeams,
  slugifyProfileHandle,
  upsertMember,
  validateBio,
  validateDisplayName,
  validateImageUrl,
} from "@/lib/hub-members";

describe("hub-members", () => {
  it("normalizes emails and unions allowlists", () => {
    expect(normalizeEmail("  You@Example.COM ")).toBe("you@example.com");
    const file = upsertMember(emptyMembersFile(), {
      email: "friend@example.com",
    });
    const allow = effectiveAllowlist(["you@example.com"], file);
    expect(allow.has("you@example.com")).toBe(true);
    expect(allow.has("friend@example.com")).toBe(true);
  });

  it("bootstraps admin when no admins exist yet", () => {
    const empty = emptyMembersFile();
    expect(
      canAccessAdmin("you@example.com", empty, {
        envAllowlist: ["you@example.com"],
      }),
    ).toBe(true);
    expect(
      canAccessAdmin("other@example.com", empty, {
        envAllowlist: ["you@example.com"],
      }),
    ).toBe(false);

    const withAdmin = upsertMember(empty, {
      email: "you@example.com",
      role: "admin",
    });
    expect(
      canAccessAdmin("friend@example.com", withAdmin, {
        envAllowlist: ["you@example.com", "friend@example.com"],
      }),
    ).toBe(false);
    expect(canAccessAdmin("you@example.com", withAdmin)).toBe(true);
  });

  it("fails closed on null file, allows ALLOWED_EMAILS bootstrap until an admin exists when ADMIN_EMAILS is unset, and protects the last admin", () => {
    expect(
      canAccessAdmin("you@example.com", null, {
        envAllowlist: ["you@example.com"],
        adminEmailsEnv: ["you@example.com"],
      }),
    ).toBe(false);

    const empty = emptyMembersFile();
    expect(
      canAccessAdmin("member@example.com", empty, {
        envAllowlist: ["member@example.com", "admin@example.com"],
        adminEmailsEnv: ["admin@example.com"],
      }),
    ).toBe(false);
    expect(
      canAccessAdmin("admin@example.com", empty, {
        envAllowlist: ["member@example.com"],
        adminEmailsEnv: ["admin@example.com"],
      }),
    ).toBe(true);

    const memberWithAvatar = setMemberImageUrl(
      empty,
      "founder@example.com",
      "https://example.com/a.png",
    );
    expect(
      canAccessAdmin("founder@example.com", memberWithAvatar, {
        envAllowlist: ["founder@example.com"],
      }),
    ).toBe(true);
    expect(
      canAccessAdmin("outsider@example.com", memberWithAvatar, {
        envAllowlist: ["founder@example.com"],
      }),
    ).toBe(false);

    const memberOnly = upsertMember(empty, {
      email: "member@example.com",
      role: "member",
    });
    expect(
      canAccessAdmin("member@example.com", memberOnly, {
        envAllowlist: ["member@example.com"],
        adminEmailsEnv: ["admin@example.com"],
      }),
    ).toBe(false);
    expect(
      canAccessAdmin("admin@example.com", memberOnly, {
        envAllowlist: ["member@example.com"],
        adminEmailsEnv: ["admin@example.com"],
      }),
    ).toBe(true);
    // Removing a plain member when no admins exist must stay allowed.
    expect(removeMember(memberOnly, "member@example.com").members).toHaveLength(0);

    const oneAdmin = upsertMember(empty, {
      email: "a1@example.com",
      role: "admin",
    });
    expect(() =>
      upsertMember(oneAdmin, { email: "a1@example.com", role: "member" }),
    ).toThrow("cannot demote the last admin");
    expect(() => removeMember(oneAdmin, "a1@example.com")).toThrow(
      "cannot remove the last admin",
    );

    const twoAdmins = upsertMember(oneAdmin, {
      email: "a2@example.com",
      role: "admin",
    });
    expect(
      upsertMember(twoAdmins, { email: "a1@example.com", role: "member" })
        .members.find((m) => m.email === "a1@example.com")?.role,
    ).toBe("member");
    expect(removeMember(twoAdmins, "a1@example.com").members).toHaveLength(1);
  });

  it("upserts, links one team per league, and removes", () => {
    let file = upsertMember(emptyMembersFile(), {
      email: "a@b.com",
      role: "member",
    });
    file = setMemberTeams(file, "a@b.com", [
      {
        league_id: "football-main",
        team_id: 3,
        team_name: "Gridiron",
        league_name: "Football",
      },
      {
        league_id: "football-main",
        team_id: 1,
        team_name: "ShouldReplace",
      },
      { league_id: "baseball-dynasty", team_id: 2 },
    ]);
    const member = file.members[0];
    expect(member.teams).toHaveLength(2);
    expect(
      member.teams.find((t) => t.league_id === "football-main")?.team_id,
    ).toBe(1);

    file = removeMember(file, "A@B.com");
    expect(file.members).toHaveLength(0);
  });

  it("enforces franchise ACL for team actions", () => {
    let file = upsertMember(emptyMembersFile(), {
      email: "owner@example.com",
      role: "member",
    });
    file = setMemberTeams(file, "owner@example.com", [
      { league_id: "golf-main", team_id: 2, team_name: "Birdies" },
    ]);
    const ctx = {
      email: "owner@example.com",
      file,
      leagueId: "golf-main",
    };
    expect(assertCanActAsTeam({ ...ctx, teamId: 2 })).toEqual({
      ok: true,
      mode: "linked",
    });
    expect(assertCanActAsTeam({ ...ctx, teamId: 1 }).ok).toBe(false);
    expect(assertCanControlAuction(ctx).ok).toBe(true);
    expect(assertCanFinalizeAuction(ctx).ok).toBe(false);

    const adminFile = upsertMember(file, {
      email: "boss@example.com",
      role: "admin",
    });
    expect(
      assertCanActAsTeam({
        email: "boss@example.com",
        file: adminFile,
        leagueId: "golf-main",
        teamId: 99,
      }),
    ).toEqual({ ok: true, mode: "bypass" });
    expect(
      assertCanFinalizeAuction({
        email: "boss@example.com",
        file: adminFile,
        leagueId: "golf-main",
      }).ok,
    ).toBe(true);

    const bypassed = assertCanActAsTeam({
      email: "owner@example.com",
      file,
      leagueId: "golf-main",
      teamId: 1,
      devBypass: true,
    });
    expect(bypassed.ok).toBe(true);
    if (bypassed.ok) expect(bypassed.mode).toBe("bypass");

    const scope = golfActingScope(ctx, [1, 2, 3]);
    expect(scope.allowedTeamIds).toEqual([2]);
    expect(scope.canFinalizeAuction).toBe(false);
    expect(scope.canSendReminders).toBe(false);
  });

  it("validates and stores custom usernames", () => {
    expect(validateDisplayName("  Jay R. ")).toBe("Jay R.");
    expect(validateDisplayName("")).toBe("");
    expect(() => validateDisplayName("x")).toThrow(/2–24/);
    expect(() => validateDisplayName("no@email")).toThrow(/letters/);

    let file = setMemberDisplayName(
      emptyMembersFile(),
      "jay@example.com",
      "The Cap",
    );
    expect(file.members[0]?.display_name).toBe("The Cap");
    expect(resolveMemberDisplayName(file.members[0], "Google Jay")).toBe(
      "The Cap",
    );
    expect(memberDisplayNameMap(file)).toEqual({
      "jay@example.com": "The Cap",
    });

    file = setMemberDisplayName(file, "jay@example.com", "");
    expect(file.members[0]?.display_name).toBeUndefined();
    expect(resolveMemberDisplayName(file.members[0], "Google Jay")).toBe(
      "Google Jay",
    );
  });

  it("slugs profile handles and enforces uniqueness", () => {
    expect(slugifyProfileHandle("The Cap")).toBe("the-cap");
    expect(slugifyProfileHandle("Jay R.")).toBe("jay-r");

    let file = setMemberDisplayName(
      emptyMembersFile(),
      "jay@example.com",
      "The Cap",
    );
    expect(memberProfileHandle(file.members[0]!)).toBe("the-cap");
    expect(findMemberByHandle(file, "the-cap")?.email).toBe("jay@example.com");
    expect(memberHandleMap(file)).toEqual({
      "jay@example.com": "the-cap",
    });

    file = upsertMember(file, { email: "other@example.com" });
    expect(() =>
      setMemberDisplayName(file, "other@example.com", "the cap"),
    ).toThrow(/already taken/);

    // Email local-part is the fallback handle when username is unset.
    expect(memberProfileHandle(file.members.find((m) => m.email === "other@example.com")!)).toBe(
      "other",
    );
  });

  it("validates and stores bios", () => {
    expect(validateBio("  Always drafting RBs.  ")).toBe("Always drafting RBs.");
    expect(validateBio("")).toBe("");
    expect(validateBio("line one\n\n\nline two")).toBe("line one\n\nline two");
    expect(() => validateBio("x".repeat(BIO_MAX + 1))).toThrow(/≤ 280/);
    // Code-point count: 280 emoji fit; UTF-16 length would be 560.
    expect(validateBio("🙂".repeat(BIO_MAX))).toBe("🙂".repeat(BIO_MAX));
    expect(() => validateBio("🙂".repeat(BIO_MAX + 1))).toThrow(/≤ 280/);
    expect(clampBioInput("🙂".repeat(BIO_MAX + 5))).toBe("🙂".repeat(BIO_MAX));
    expect(bioCharCount("🙂a")).toBe(2);

    let file = setMemberBio(
      emptyMembersFile(),
      "jay@example.com",
      "Commissioner by day.",
    );
    expect(file.members[0]?.bio).toBe("Commissioner by day.");

    file = setMemberDisplayName(file, "jay@example.com", "The Cap");
    expect(file.members[0]?.bio).toBe("Commissioner by day.");
    expect(file.members[0]?.display_name).toBe("The Cap");

    file = setMemberBio(file, "jay@example.com", "");
    expect(file.members[0]?.bio).toBeUndefined();
  });

  it("stores https avatars and skips no-op writes", () => {
    expect(validateImageUrl("https://lh3.googleusercontent.com/a/x")).toMatch(
      /^https:/,
    );
    expect(() => validateImageUrl("http://insecure.example/a.png")).toThrow(
      /https/,
    );
    expect(() =>
      validateImageUrl("https://lh3.googleusercontent.com/a/x\r\nX-Injected: 1"),
    ).toThrow(/control characters/);

    const file = setMemberImageUrl(
      emptyMembersFile(),
      "jay@example.com",
      "https://lh3.googleusercontent.com/a/photo",
    );
    expect(file.members[0]?.image_url).toBe(
      "https://lh3.googleusercontent.com/a/photo",
    );
    expect(memberImageMap(file)).toEqual({
      "jay@example.com": "https://lh3.googleusercontent.com/a/photo",
    });

    const same = setMemberImageUrl(
      file,
      "jay@example.com",
      "https://lh3.googleusercontent.com/a/photo",
    );
    expect(same).toBe(file);
  });
});
