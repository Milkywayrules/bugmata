import { find, isFixed, load, make, request, rupiah, say } from "./lib.js";

const pageSize = 5;
let orders = await load("/api/orders");
let page = 0;
let selected = new Set();

const sorted = () =>
  find("#sort").value === "total" ? orders.toSorted((a, b) => b.total - a.total) : orders;
const visible = () => sorted().slice(page * pageSize, (page + 1) * pageSize);

function showList() {
  const rows = visible();
  find("#rows").replaceChildren(
    ...rows.map((order, row) => {
      const box = make("input", {
        type: "checkbox",
        checked: selected.has(order.id),
        ariaLabel: `Select order ${order.id}`,
      });
      box.addEventListener("change", () => {
        if (box.checked) selected.add(order.id);
        else selected.delete(order.id);
      });
      const details = make("button", { textContent: "Details" });
      details.addEventListener("click", () => {
        const list = isFixed("wrong-order") ? sorted() : orders;
        const { id } = list[page * pageSize + row];
        history.pushState(null, "", `/orders?order=${id}`);
        route();
      });
      return make(
        "tr",
        {},
        make("td", {}, box),
        ...[order.id, order.customer, rupiah(order.total)].map((value) =>
          make("td", { textContent: value }),
        ),
        make("td", {}, details),
      );
    }),
  );
  find("#place").textContent =
    `Page ${page + 1} of ${Math.max(1, Math.ceil(orders.length / pageSize))}`;
  find("#previous").disabled = page === 0;
  find("#next").disabled = (page + 1) * pageSize >= orders.length;
}

function shownOrder() {
  const id = Number(new URLSearchParams(location.search).get("order"));
  return orders.find((order) => order.id === id);
}

function route() {
  const order = shownOrder();
  // A message or a used button belongs to the order that was shown before.
  say("");
  find("#refund").disabled = false;
  find("#list").hidden = Boolean(order);
  find("#order").hidden = !order;
  if (!order) return showList();
  find("#order h2").textContent = `Order ${order.id}`;
  find("#who").textContent = `${order.customer}, ${rupiah(order.total)}`;
  find("#saved-note").textContent = order.note;
}

let openRefunds = 0;
let mostRefunds = 0;
find("#refund").addEventListener("click", async () => {
  if (isFixed("double-refund")) find("#refund").disabled = true;
  const { id } = shownOrder();
  openRefunds += 1;
  try {
    const { refunds } = JSON.parse((await request("POST", "/api/orders/refund", { id })).text);
    // The answers to a double click can arrive in either order, so show the highest.
    mostRefunds = Math.max(mostRefunds, refunds);
    say(mostRefunds === 1 ? "1 refund was sent." : `${mostRefunds} refunds were sent.`);
  } finally {
    openRefunds -= 1;
    if (openRefunds === 0) mostRefunds = 0;
  }
});
if (isFixed("enter-loses-note")) {
  find("#note-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const order = shownOrder();
    const answer = await request("POST", "/api/orders/note", {
      id: order.id,
      note: find("#note").value,
    });
    order.note = JSON.parse(answer.text).note;
    find("#saved-note").textContent = order.note;
    find("#note").value = "";
  });
}
find("#sort").addEventListener("change", () => {
  page = 0;
  showList();
});
find("#previous").addEventListener("click", () => {
  page -= 1;
  showList();
});
find("#next").addEventListener("click", () => {
  page += 1;
  showList();
});
find("#all").addEventListener("change", (event) => {
  const chosen = isFixed("archives-too-many") ? visible() : orders;
  selected = new Set(event.target.checked ? chosen.map((order) => order.id) : []);
  showList();
});
find("#archive").addEventListener("click", async () => {
  const { archived } = JSON.parse(
    (await request("POST", "/api/orders/archive", { ids: [...selected] })).text,
  );
  orders = await load("/api/orders");
  selected = new Set();
  page = 0;
  find("#all").checked = false;
  showList();
  say(archived === 1 ? "1 order was archived." : `${archived} orders were archived.`);
});
find("#back").addEventListener("click", () => {
  history.pushState(null, "", "/orders");
  route();
});
addEventListener("popstate", route);
route();
