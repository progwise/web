@AGENTS.md

# Review findings on a pull request

When a review leaves findings on a pull request you are working on, handle them in this order.

1. Read the review summary and every inline thread.
2. Check each finding against the code before changing anything. Where a test can show the problem, write the failing test first. If a finding is wrong, say so and explain why.
3. Fix the valid findings in a new commit on the pull request's branch. Keep the tests that reproduced them.
4. Correct everything else the finding made wrong, such as the pull request description, issues and documentation.
5. Reply in each review thread. Say whether the finding was correct, what changed, in which commit and how you verified it.
6. Leave the threads open. The reviewer resolves a thread after checking the fix.
7. Tell Michael what you found and what you changed. Merging stays his decision, because a merge to `main` deploys to production.
