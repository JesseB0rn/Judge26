# Motion review

**Reviewed:** 2026-12-27, from image series of each interaction\
**Follows:** [Production polish review](polish-review.md) (E1-02 introduced the motion tokens)\
**Basis:** Apple's Human Interface Guidelines, _Motion_: purposeful, brief, optional, and never in
the way of the next tap

## 1. How to look at motion

```sh
STRIPS_OUT=<dir> pnpm --filter @judge26/e2e motion-strips
```

Each interaction is recorded at one sixth of its speed and laid out as one labelled picture, once
normally and once with Reduce Motion (`--reduced`). The series are for looking at; the rules that
can be tested are in `apps/web/src/shared/__tests__/motion.spec.ts`. Smooth scrolling is the one
thing the recorder cannot slow down.

Covered: score sheet, step by step, submit dialog, slide to confirm, "Submitted", phone tab bar,
live ranking, tabs, chips, planner and the games tree. Not covered: TV mode, table standings,
deliberation, robot check and the activity log. They use the same building blocks.

## 2. What the series showed, and what was built

| Interaction         | Before                                                        | Now                                                                 | Reduce Motion                             |
| ------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| Dialogs             | Cut in and out: their animation classes never matched Reka UI | Grow from the button that opened them, leave faster than they came  | Fade in place                             |
| Segments and tabs   | The mark blinked across                                       | The mark slides; new content fades in                               | The mark fades                            |
| Step by step        | Next and Back looked the same                                 | Steps come from the side they lie on; a swipe follows the finger    | Fade; a swipe still works                 |
| Expand and collapse | Text ran over the next row; closing cut                       | Unfolds, pushing the rows below                                     | Opens at once, content fades              |
| Rank change         | Passing rows showed through each other                        | Rows are opaque, the climbing team passes on top                    | New order at once; the marks stay         |
| Total on the sheet  | Cut                                                           | Rolls up or down with the value                                     | Cross-fade                                |
| Missing answer      | Highlight only                                                | Highlight and a short shake                                         | Highlight only                            |
| Slide to confirm    | Label around the handle; stayed blue after confirming         | Label gives way; turns green and the check lands                    | Colour and check, no travel after release |
| "Submitted"         | The old sheet flashed before the dashboard                    | Stays solid until the old page is gone, then uncovers the dashboard | Same, shorter                             |
| Planner             | Dropped blocks and the warning jumped                         | Blocks glide to their place, the warning unfolds                    | At once; the warning fades                |
| Buttons and chips   | Colour only                                                   | Press to 97 %                                                       | Dim                                       |
| Scrolling by script | Smooth even with Reduce Motion                                | Smooth                                                              | Arrives at once                           |

Menus, the line under the event navigation and snack bars already worked and were kept.

| Series      | Before                                               | After                                               | Reduce Motion                                                |
| ----------- | ---------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| Dialog      | [open](screenshots/motion/before/09-dialog-open.jpg) | [open](screenshots/motion/after/09-dialog-open.jpg) | [open](screenshots/motion/after/09-dialog-open--reduced.jpg) |
| "Submitted" | [moment](screenshots/motion/before/13-submitted.jpg) | [moment](screenshots/motion/after/13-submitted.jpg) | [moment](screenshots/motion/after/13-submitted--reduced.jpg) |
| Rank change | [rows](screenshots/motion/before/33-rank-change.jpg) | [rows](screenshots/motion/after/33-rank-change.jpg) | [rows](screenshots/motion/after/33-rank-change--reduced.jpg) |

## 3. Rules for new motion

- Use the tokens in `main.css`: 120 ms for feedback, 200 ms for leaving, 320 ms for arriving,
  480 ms only for something that crosses the screen.
- Surfaces with text do not bounce. The spring is for small marks such as a check.
- Nothing waits for an animation: the new state is real and usable from its first frame. A closing
  dialog gives the page back at once (see `j-overlay` in `main.css`), not when it is gone.
- With Reduce Motion nothing travels, zooms or shakes. Whatever the motion said is still said, by
  a fade, a colour or a mark that stays.
- Reuse `FoldOut`, `FoldCell`, `SegmentThumb`, `RollingNumber` and `shared/motion.ts`. Scripts
  scroll with `scrollBehavior()`.
- Reka UI marks state as `data-state="open"`. Tailwind's `data-open:` never matches it.
