/** Something that QA can read and act on. */
export class Problem extends Error {}

export const sayProblem = (error: unknown): string => {
  if (error instanceof Problem) return error.message;
  console.error(error);
  return "Something went wrong. Please try again.";
};
