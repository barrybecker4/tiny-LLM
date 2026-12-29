// Shows newcomers the way to the lesson. Someone who has opened the lesson before doesn't need that anymore.

import { hasNotes } from "./notes.ts";
import { find } from "./page.ts";

find("welcome").hidden = hasNotes();
