# Wild Trails roadmap

A goal under **Decided** comes from a ruling or from this repository's own documents. Goals are in order. A goal added
later under **Proposed** comes after them, and the owner may strike it. Check what is already live before you plan, because
this page says where the product is going and not what is built. Each task should change something a player can see, do or
rely on.

**How far to go:** on 2026-12-24 the owner asked for better graphics, look, feel, interface and gameplay, and left the
choices to whoever plans and builds. So a better-looking or more enjoyable round is reason enough for a task. Judge from the
round as a player sees it: is it clear what to do, does it look good, is it fun, where would I stop? A play report, where
there is one, has pictures of it. Plan one or two tasks at a time, the ones a player gains most from, and leave a goal alone
once it is reached. If every goal here is reached, plan nothing.

**Who it is for:** someone with a phone and ten quiet minutes who likes animals and comes back to fill the journal.

## First

**The player and the animals look much better.** The owner asked for this on 2027-01-02 (note-eb78539480fdbe21), and it comes
before every goal below. The player is a charming young naturalist in colours that stand out on every ground. Each animal
looks and moves like a real one: a face, two or three natural colours with markings, and habits of its own. It keeps the
outline it already has, and the journal shows the same animal. WILDTRAILS-T61 to T65 do the player, the Meadow and the size on
a phone. Then go land by land, in the order of `BIOME_ORDER` in `src/utils/constants.ts`: how a land's animals look and move,
built as the Meadow's are. The goal is reached when every land is done. Saved journals and the catching rules do not change,
it stays smooth on a phone, and each pull request shows before and after pictures, close up and at play size.

**Then the world itself is beautiful.** The owner asked for this on the same day (note-a5b29afeb8f989cb). It comes after the
player and the animals of the Meadow, and before every goal below. A new player should want to walk into the land they see:
bright days, golden dawns and dusks, blue nights that hide nothing, a colour for each land, scenery in groups with open places
between them, small life in the air, and a screen like a naturalist's field journal. WILDTRAILS-T66 to T70 do the light, the
colours, the screen, and the scenery, grass and small life of the Meadow. Three wishes of the note have no task yet, and come
next:

- The supply hut looks like a place somebody lives in, with a lit window and a bit of smoke.
- The edge between two lands blends and is not a hard straight line.
- Water moves and shines. No water lies in the Meadow, so do it with the Wetland.

After that go land by land, in the same order as the animals, and give each land its own scenery, grass and small life. Saved
journals and the rules of the game do not change, everything stays drawn in code and smooth on a phone, the animals stay easy
to see, and each pull request shows before and after pictures.

## Decided

1. **The journal is never lost.** The player's catches, research and unlocked lands stay on the device through every
   update, rollback and full or blocked storage.
2. **It plays on a phone as well as on a keyboard.** Every control works by touch, by key and with a screen reader, and
   every hint names the control that the player really has.
3. **The player becomes a naturalist.** Players make progress by learning how animals live: what they eat, when they are
   out, where they shelter. The facts are true, and nothing rewards grinding or punishes a day away.
4. **It always opens and always says what is wrong.** A device that cannot draw the game gets a plain sentence.
5. **Every land teaches by doing.** The first lands teach with missions such as "catch 2 at dawn". The Pine Forest, the Cave and
   the Alpine have no mission at all (`MISSIONS` in `src/utils/constants.ts`, 2026-12-24) and leave their lesson to the text
   (docs/gameplay-arc-review-recon.md). The goal is reached when each of the three has one mission that uses its lesson. Such
   a mission opens nothing and blocks nothing.
6. **An empty page invites.** In the journal, an animal that is still missing from an open land shows "???" and nothing else.
   It should give one true clue, such as when it is out, where it shelters or what it eats. Its name stays a surprise.
7. **Always a next step.** Without opening a panel, the player sees what to look for now and where. If that animal is not out
   at this hour, the screen says when it is.
8. **Panels read at a glance.** On a phone, the journal, the missions and the research each show what the player came for
   without scrolling, in few words. The rest is one tap away.
9. **Animals you know from afar.** On a phone, a player can tell the animals of one land apart by outline, size and the way
   they move, before any name appears.

These were built in December 2026. Improve them where a play shows a fault, but do not redo them: sneaking, the "!" and the
ring that fills around a calm animal; shadows and footprints; the net, the sparks, the vibration and the card for a new animal;
buttons that answer the keyboard and a screen reader. On 2027-01-02 the owner opened the ground, the light, the water, the
scenery and the look of the screen again (see "First").

Always: `src/game/` never imports three, tuning values live in `src/utils/constants.ts`, and shapes and sounds are made in
code.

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
