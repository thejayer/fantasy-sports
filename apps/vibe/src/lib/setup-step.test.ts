import { describe, expect, it } from "vitest";

import {
  firstIncompleteSetupStep,
  resolveSetupStep,
} from "./setup-step";

describe("firstIncompleteSetupStep", () => {
  it("starts at GitHub when nothing is connected", () => {
    expect(
      firstIncompleteSetupStep({ githubConnected: false, workoutCount: 0 }),
    ).toBe(1);
  });

  it("lands on step 2 when GitHub is connected and there are no workouts", () => {
    expect(
      firstIncompleteSetupStep({ githubConnected: true, workoutCount: 0 }),
    ).toBe(2);
  });

  it("lands on step 3 when both GitHub and workouts are connected", () => {
    expect(
      firstIncompleteSetupStep({ githubConnected: true, workoutCount: 4 }),
    ).toBe(3);
  });

  it("stays on GitHub if workouts exist but GitHub is not connected", () => {
    expect(
      firstIncompleteSetupStep({ githubConnected: false, workoutCount: 2 }),
    ).toBe(1);
  });
});

describe("resolveSetupStep", () => {
  it("honors a valid ?step= even when jumping backwards or ahead", () => {
    expect(
      resolveSetupStep({
        githubConnected: true,
        workoutCount: 3,
        stepParam: "1",
      }),
    ).toBe(1);
    expect(
      resolveSetupStep({
        githubConnected: false,
        workoutCount: 0,
        stepParam: "3",
      }),
    ).toBe(3);
    expect(
      resolveSetupStep({
        githubConnected: true,
        workoutCount: 0,
        stepParam: "2",
      }),
    ).toBe(2);
  });

  it("ignores invalid ?step= and resumes at the first incomplete step", () => {
    expect(
      resolveSetupStep({
        githubConnected: true,
        workoutCount: 0,
        stepParam: "9",
      }),
    ).toBe(2);
    expect(
      resolveSetupStep({
        githubConnected: true,
        workoutCount: 1,
        stepParam: "0",
      }),
    ).toBe(3);
    expect(
      resolveSetupStep({
        githubConnected: false,
        workoutCount: 0,
        stepParam: "two",
      }),
    ).toBe(1);
    expect(
      resolveSetupStep({
        githubConnected: true,
        workoutCount: 0,
        stepParam: null,
      }),
    ).toBe(2);
    expect(
      resolveSetupStep({
        githubConnected: true,
        workoutCount: 2,
      }),
    ).toBe(3);
  });
});
