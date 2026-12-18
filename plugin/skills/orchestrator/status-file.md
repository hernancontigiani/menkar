# The project's status file

Read this before you write the project's status file: a task closing, a renew, a quit, or the file
past its size limit.

It is an **index of the current state, not a log**: what is decided and where it lives, what is
open and who decides, what is in flight. Tasks and topics live in Menkar, not there.

- **What stops being true leaves it in the same change**: to a history file nobody loads, if the
  project keeps one, or deleted.
- **A renew or a quit rewrites it in place**; never a new dated section ("state as of ‹date›").
- **The human's decisions go where the project keeps decisions**; with none, in a closed topic's
  decision. Not back into the index "so they are not lost".
- **What waits on a third party** (CI, another session, a meeting) goes in its task's
  `waiting_on`; with no task, create one.
- **Closing a task**: its line leaves the file, what it left open enters in one line, its delivery
  notes go to the history file or nowhere, now; and the task's prompt file is deleted.
- **Its size limit is agreed with the human**, per project; when they have none in mind, 200 lines.
  Past it, prune the file.
