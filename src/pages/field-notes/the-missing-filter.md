---
layout: ../../layouts/PforteFieldNote.astro
lang: en
title: The missing filter
description: A customer tried to edit several accounts in Pforte. Every save cost him his filter. Here’s what Claude Code changed and what Codex spotted in review.
imageAlt: A cartoon customer points at the user list and asks in German, “Where’s my filter?” A blue filter jumps out of the screen. The developer blushes behind his coffee cup.
hook: Customer clicks. Developer looks sheepish … and turns red.
---

I’d just delivered [Pforte](https://pforte.dev/) and was watching my customer use it. He filtered the user list, opened an account, made a change and hit Save. Back at the list, his filter was gone. Next account, same drill.

## Where the customer wanted to pick up

With a little encouragement, my customer told the assistant what he needed in his own words. After saving, he wanted to move on to the next account in the same list. Our architecture agent helped prepare the change. Codex wrote up the requirements in [the technical ticket](https://github.com/progwise/pforte/issues/136).

Next time, we want to capture the customer’s description in their own words.

Claude Code put the search, filters and page number in the URL. Going back after a save now brought him to the same selection. All checks passed.

## Green checks, wrong list

Codex spotted a second bug in its independent review. If Pforte could load the users but failed to load the available filters, it quietly showed everyone. Looked fine. Just the wrong list.

Claude Code fixed it and added a regression test. A failed filter lookup now shows an error. Once the filters are available again, the same link brings back the right selection.

Within hours of the ticket, the change had been reviewed and was ready for the next release. The workflow from ticket to reviewed code ran automatically. My customer decides when it goes live.

[Read what Codex flagged and how Claude Code fixed it in the pull request](https://github.com/progwise/pforte/pull/138)
