// "See the code": shows the lines behind a picture. Every link with the class "code" leads to a file on GitHub, and ends
// with the name of a piece of code. We show that piece right here, so that nobody has to leave the page.

import { findCode, isComment } from "./excerpt.ts";
import { button, make } from "./page.ts";

const title = make("h2");
const place = make("p");
const code = make("pre");
const whole = make("a", "", "See the whole file on GitHub");
const dialog = make("dialog", "code-box", make("div", "top", title, button("Close", () => dialog.close())), place, code, make("p", "", whole));
dialog.setAttribute("aria-labelledby", (title.id = "code-title"));
code.tabIndex = 0; // So that the keyboard can scroll it.
document.body.append(dialog);

async function show(link: HTMLAnchorElement): Promise<void> {
  const [file, name] = link.href.split("/blob/master/")[1].split("#");
  const response = await fetch(new URL(`../source/${file}.txt`, import.meta.url));
  const excerpt = response.ok ? findCode(await response.text(), name) : undefined;
  if (!excerpt) return void location.assign(link.href.split("#")[0]); // The file on GitHub is the next best thing.
  const { first, last, lines } = excerpt;
  title.textContent = name.split(".").at(-1)!;
  place.textContent = first === last ? `Line ${first} of ${file}` : `Lines ${first} to ${last} of ${file}`;
  code.replaceChildren(...lines.map((line, i) => {
    const comment = isComment(line) ? 0 : line.search(/\/\/ /);
    const [plain, quiet] = comment < 0 ? [line, ""] : [line.slice(0, comment), line.slice(comment)];
    const row = make("span", "line", plain, make("i", "", quiet), "\n");
    row.dataset.number = String(first + i);
    return row;
  }));
  whole.href = `${link.href.split("#")[0]}#L${first}-L${last}`;
  dialog.showModal();
  code.scrollTop = 0;
}

document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>("a.code");
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  show(link);
});
// A click next to the box closes it.
dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
