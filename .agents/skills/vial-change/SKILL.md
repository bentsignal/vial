---
name: vial-change
description: How to make any change to Vial, from starting to handing it over, on main or in a worktree, and what "ship it" means. Use at the start of every feature, fix or tweak, and when the owner says ship it, merge it or looks good.
---

# Changing Vial

Read `AGENTS.md` first.

## Where you are

- **A worktree or feature branch**: work and commit there. It reaches `main` only when the owner says to
  ship it.
- **The main checkout on `main`**: work there directly. Other threads may be at it too, so commit only your
  own files and leave changes you did not make alone.

## Making it

1. Fix the cause. For anything slow or uneven, measure before and after.
2. `blood check --all-errors`, and the tests of the packages you touched. Test new logic in `clip`, `win` or
   `library` where it can be tested without a window.
3. Build it and use it. Take a screenshot of every page that changed and look at it.
4. After any change to recording, saving or sound: `python tools/smooth.py`, and `python tools/smooth.py 16`
   (the number of cores). Compare with the numbers it names as good.
5. Keep each file's line endings, and update `README.md` and `AGENTS.md` where they are no longer true.

Commit when it works. Tell the owner what to try, not what you did.

## Shipping

"Ship it" means: bring the branch up to date with `origin/main`, check and test again, merge it into `main`
and push. Remove the branch and its worktree once it is merged. **Shipping is not releasing**: nobody gets
the change until a release, so do not start one, and say that it goes out with the next.
