# teamusage

## Design skills

The design skills in `.claude/skills/` are part of how UI work is done in this repository. Before writing,
changing or reviewing anything a person sees or touches (the dashboard and every page under
`packages/server/web/`, the landing page, the team page, design mock-ups), load the matching skill with the
Skill tool and follow it. Load it first, before reading code or proposing a design. When several match, load
each one. When none obviously matches, load `ask-emil`, which routes to the right one.

| The work | Skill |
|----------|-------|
| Building or polishing a component: press and hover states, popovers, tooltips, transitions, small details | `emil-design-eng` |
| Layout, typography, materials, depth, spring and gesture-driven motion | `apple-design` |
| Trying several different versions of a piece of UI before choosing one | `prototype` |
| Checking UI against worst-case data: long names, empty lists, huge numbers, non-Latin text | `break-ui` |
| Making the pages feel right on a phone | `mobile-native` |
| Adding an animation | `animate` |
| Several elements that move together: staggered lists, entrances, view swaps | `choreograph` |
| Drag, swipe, sheets, anything dismissed with a gesture | `gestures` |
| An animation that stutters, or choosing which property to animate | `animation-performance` |
| Reviewing motion code | `review-animations` |
| Auditing existing motion and planning improvements | `improve-animations` |
| Finding places that should animate and do not | `find-animation-opportunities` |
| Removing motion the interface does not need | `remove-animations` |
| Naming a motion effect from a loose description | `animation-vocabulary` |
| Choosing a frontend library | `pick-ui-library` |
| Adding, changing, translating or reviewing any text a person reads, in English or Russian | `native-text` |
| Turning design corrections from a session into lasting rules | `learn-taste` |

`ask-sonner` and `animate-expo` cover Sonner (React) and React Native; this repository uses neither.
`write-swift` is for Swift code.

After UI work that is more than a text change, run `break-ui` on what was built and `review-animations` on any
motion that was added, before calling the work done.

After any change to a text a person reads, a text change included, run `native-text` on every string that was
added or changed, in both languages: each must read as a native speaker would write it, with nothing that sounds
translated or machine-written. A reviewer of such a change runs it too and returns its table.

The skills give the principles; the repository's own rules decide how they are built here. The dashboard is
vanilla TypeScript built with Vite under a strict Content-Security-Policy, with every string in English and
Russian (`packages/server/web/src/i18n.ts`). Where a skill reaches for a library or a framework, apply the idea
with what the repository already has, and ask before adding a dependency.

## Which model does which work

The session that runs a plan (the controller) hands work to subagents. An agent dispatched without `model` runs on
the controller's own model, which is the dearest one, so every dispatch names its model. Pick the cheapest that can
do the job:

| The work | Model |
|----------|-------|
| Running the plan: briefs, rulings, the ledger, checking a returned diff inline, talks with the owner | Fable (the session itself) |
| A review where a miss is costly: who sees whom (access rules), what leaves a person's machine, the final review of a whole branch | Fable |
| A task with design decisions the plan did not settle, a hard bug, a change across packages, a second attempt after Sonnet failed | Opus |
| A task the plan spells out: routes, stores, pages, cards, tests, a fix round with a list of findings, documents | Sonnet |
| Searching and listing, mechanical edits (a rename, a moved helper), running a command and reporting counts, `native-text` on a few strings | Haiku |

- Start one step lower when unsure, and move up only after the cheaper model returned work that did not pass; say in
  the ledger which model did what, so the next choice rests on what happened.
- Whatever the model, an implementer saves its failing test run before it writes the code, and the controller reads
  that file: every model has at times written the code first.
- A small fix after a review is checked inline by the controller, not by a new agent.
- Do not pass `effort`; the model's own default stands unless the owner asks.
