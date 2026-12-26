import { expect, it } from "vitest";
import { confirmPassword } from "@/server/reauth";
import { createUser, PASSWORD } from "./helpers";

it("counts parallel guesses, so that not more than five are checked", async () => {
  const [user, other] = [await createUser(), await createUser()];
  const guesses = await Promise.all([...Array.from({ length: 20 }, (_, index) => "falsches-passwort-" + index), PASSWORD].map((guess) => confirmPassword(user.id, guess)));
  expect(guesses.filter((result) => result === "invalid")).toHaveLength(5);
  expect(guesses.filter((result) => result === "blocked")).toHaveLength(16);
  // A success clears the count, so changes in a row are never blocked.
  for (let index = 0; index < 7; index++) expect(await confirmPassword(other.id, PASSWORD)).toBe("ok");
});
