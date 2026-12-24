export const SETUP_STEPS = [1, 2, 3] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type SetupStepInput = {
  githubConnected: boolean;
  workoutCount: number;
  stepParam?: string | null;
};

function parseStep(raw: string | null | undefined): SetupStep | null {
  if (raw === "1" || raw === "2" || raw === "3") {
    return Number(raw) as SetupStep;
  }
  return null;
}

/** First incomplete step: GitHub → workouts → ready. */
export function firstIncompleteSetupStep(input: {
  githubConnected: boolean;
  workoutCount: number;
}): SetupStep {
  if (!input.githubConnected) return 1;
  if (input.workoutCount <= 0) return 2;
  return 3;
}

/**
 * Resume at the first incomplete step, unless `?step=` is 1, 2, or 3
 * (jumping to any step is allowed, including backwards).
 */
export function resolveSetupStep(input: SetupStepInput): SetupStep {
  const requested = parseStep(input.stepParam);
  if (requested) return requested;
  return firstIncompleteSetupStep(input);
}
