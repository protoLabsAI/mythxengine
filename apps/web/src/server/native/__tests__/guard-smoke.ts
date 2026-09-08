import { runGuardFixture } from "./guard-fixture";

runGuardFixture().then(
  () =>
    console.log(
      "Local native guard HTTP fixture passed; no app data or provider runtime accessed."
    ),
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  }
);
