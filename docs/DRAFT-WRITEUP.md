# Devlog #0: the scaffolding, before there's a game

*Draft for review — not posted anywhere yet. 2026-08-28.*

Nothing in this repository is playable. I want to say that first because everything else
below is about tooling, and tooling posts are exactly the kind of thing that can read like
progress when the actual game is still zero scenes and zero lines of gameplay code. It
isn't progress on the game. It's the harness the game gets checked against once I've
written it, and I'd rather a devlog with an honest zero in it than one that quietly implies
otherwise.

Here's the pitch, for anyone landing on this cold: **merkhet** is a single-screen
wave-survivor where the seed rotates once a day at midnight UTC, so every run today is
against the exact same monsters everyone else is fighting today, and the leaderboard is
where that becomes visible — strangers, same world, same ten minutes. Local 2-player co-op
on one arena, real win and lose endings, browser and Windows builds. It's named after an
Egyptian instrument for reading the hour off the night sky: the stars are identical for
every observer, only the reading differs. That's the whole game, structurally.

I'm building it in Godot, in GDScript, and I'm building it with an AI agent doing a very
specific and deliberately narrow job: it does not write gameplay. Not the movement code,
not the spawn logic, not the level-up screen, not the run-end condition — none of it. Every
line of the actual game gets typed by me. What the agent owns is everything around that: a
test harness that can run a Godot scene headless and tell me whether it behaves the way I
think it does, a small backend for the daily seed and the leaderboard, continuous
integration, and the documentation that's supposed to keep this honest. If that division
ever blurs — if letting the agent "just fix it" would be faster in some moment — that
session has failed regardless of what the commit says. I'm writing that rule down here
because it's the whole point of doing this in public.

So what actually exists right now, and what did I check before writing this. There's a
headless test harness (`tools/gdharness/`) that launches Godot with no window, feeds it
scripted input on an exact frame schedule, and asserts on named checkpoints — position,
tick counts, a seeded random draw. It doesn't have a game to test yet, so it's been proven
against its own tiny fixture project instead: one node that moves under input, deliberately
not the game. Both directions work — a scenario built to pass, passes; a scenario built to
fail, fails, with the exact expected-versus-actual values printed per checkpoint. That
distinction matters more than it sounds like it should: a harness that can only ever say
PASS isn't a harness, it's decoration.

There's a backend, too — a Cloudflare Worker that will publish the daily seed and hold the
leaderboard once a game exists to talk to it. It's never been deployed; every test runs
against a real local database inside a workerd sandbox instead. It signs and validates
every submitted run, rejects the ones that are mathematically impossible for their duration,
and quietly flags the suspiciously-good-but-not-impossible ones without hiding them — a
distinction I think matters more for a daily leaderboard than a hard ban would.

And there's a continuous-integration workflow that, right now, mostly says "skipped" on
purpose. Three of its steps — the unit tests, the web export, the browser smoke test — need
a Godot project to exist before they can do anything, and none exists yet. So instead of
being silently absent, they print exactly what's missing and exit cleanly. I'd rather a
green checkmark that's honestly a shrug than one that's quietly lying.

None of this has run on GitHub Actions yet, because there's no remote yet — everything so
far is local commits only. That's next: I create the project, move a sprite around with
eight lines of code I type myself, and that becomes the first real commit this devlog is
actually about.

**Reproduce what's here:**

```bash
pnpm install
pnpm test                       # tooling + backend, all green, no Godot game required
pnpm run harness:fixture        # gdharness against its own fixture — must PASS
pnpm run harness:fixture:fail   # the fixture's must-fail scenario — must FAIL
```

Full state: [`docs/PROGRESS.md`](PROGRESS.md). Every place this diverges from the original
plan, and why: [`docs/DEVIATIONS.md`](DEVIATIONS.md). What isn't known or measured yet:
[`docs/LIMITATIONS.md`](LIMITATIONS.md).
