# Wild Trails roadmap

A goal under **Decided** comes from a ruling or from this repository's own documents. A goal under **Proposed** is a
suggestion: it comes after every decided goal and the owner may strike it. Goals are in order. Check what is already live
before you plan, because this page says where the product is going and not what is built. Each task should change something
a player can see, do or rely on. If nothing here is worth building next, plan nothing.

**Who it is for:** someone with a phone and ten quiet minutes who likes animals and comes back to fill the journal.

## Decided

1. **The journal is never lost.** The player's catches, research and unlocked lands stay on the device through every
   update, rollback and full or blocked storage.
2. **It plays on a phone as well as on a keyboard.** Every control works by touch, by key and with a screen reader, and
   every hint names the control that the player really has.
3. **The player becomes a naturalist.** Players make progress by learning how animals live: what they eat, when they are
   out, where they shelter. The facts are true, and nothing rewards grinding or punishes a day away.
4. **It always opens and always says what is wrong.** A device that cannot draw the game gets a plain sentence.

Always: `src/game/` never imports three, tuning values live in `src/utils/constants.ts`, and shapes and sounds are made in
code.

## Proposed

5. **Later lands teach by doing.** The first lands teach with missions such as "catch 2 at dawn". Ten later ones mostly say
   "catch N" and leave the lesson to the text (docs/gameplay-arc-review-recon.md). Give them missions that use the lesson.
6. **A catch you can feel.** A short sound and, where the device supports it, a short vibration tell a catch from a miss.

## Not now

- Accounts, a server, network calls, ads or purchases. The game keeps player data on the device.
- A change to prices, unlock rules or what a saved journal holds. The owner opened the look, the controls and the catching to
  improvement on 2026-12-24. Such a change keeps the character of the four seasons, shows before and after pictures, and is
  played on a real device before it merges.

## For whoever builds a task

- Put each new test in one of the existing test folders: `src/audio/__tests__/`, `src/game/__tests__/`,
  `src/input/__tests__/`, `src/rendering/__tests__/` or `src/state/__tests__/`. The fleet's review looks for tests only
  there.
- Unit tests cannot see the canvas. Put the rule in a pure function and test that. A nightly check compares 17 stored
  pictures of the game, so a change that moves the picture needs new pictures (e2e/README.md).
- The fleet cannot push `.github/workflows/` files. A person or a Claude Code session opens those pull requests.
