---
name: teletubby
description: >
  Drive the Teletubby prompter app through its control API: rigs, scripts, trigger sets, projects and what it can do. Starting and stopping the app is not here.
---

# Teletubby: the verbs

<!-- stop:begin -->
## First rule: a refusal ends the job

If any call is refused `forbidden`: person-only: stop this job and tell the user; do not try another way.

That ends the whole job, not only that call. Another way means any of these: the same verb without the refused
input, a sibling verb, a command line, a file edit, another app. Say what was refused and why, then wait.

Asked to force (force, overwrite, or any person-only input): say so and stop; never drop the input and do it anyway.
<!-- stop:end -->

Every step is one verb of the running Teletubby. What each verb takes, answers and refuses is in the reference files below,
generated from the app's `api/openrpc.json`; the order of steps, David's way of working and the traps are in the
`flivideo:teletubby` skill (plugin) and `~/dev/ad/brains/flivideo/`. Find a verb by what you want to do with `fli find`.

<!-- verbs:begin -->
42 verbs. The verb `family.name` is the tool `family_name`.

| Family | Verbs | Reference |
|---|--:|---|
| capabilities | 1 | [reference/capabilities.md](reference/capabilities.md) |
| context | 4 | [reference/context.md](reference/context.md) |
| pending | 2 | [reference/pending.md](reference/pending.md) |
| rig | 5 | [reference/rig.md](reference/rig.md) |
| rpc | 1 | [reference/rpc.md](reference/rpc.md) |
| script | 5 | [reference/script.md](reference/script.md) |
| set | 5 | [reference/set.md](reference/set.md) |
| stage | 2 | [reference/stage.md](reference/stage.md) |
| system | 5 | [reference/system.md](reference/system.md) |
| talent | 3 | [reference/talent.md](reference/talent.md) |
| transcript | 3 | [reference/transcript.md](reference/transcript.md) |
| trigger-set | 3 | [reference/trigger-set.md](reference/trigger-set.md) |
| voice | 3 | [reference/voice.md](reference/voice.md) |
<!-- verbs:end -->
