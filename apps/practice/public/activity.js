import { find, isFixed, load, make } from "./lib.js";

const list = find("#activity");
let shown = 0;
let loading = false;

async function more() {
  if (loading) return;
  loading = true;
  const from = isFixed("repeated-activity") ? shown : Math.min(shown, 20);
  const { entries, total } = await load(`/api/activity?from=${from}`);
  list.append(
    ...entries.map((entry) => make("p", { textContent: `Entry ${entry.number}: order updated` })),
  );
  shown += entries.length;
  loading = shown >= total;
}

list.addEventListener("scroll", () => {
  if (list.scrollTop + list.clientHeight >= list.scrollHeight - 20) more();
});
more();
