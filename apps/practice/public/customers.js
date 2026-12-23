import { find, isFixed, load, make, oldRequest, say } from "./lib.js";

let latest = 0;

function show(customers) {
  find("#customers").replaceChildren(
    ...customers.map((customer) =>
      make(
        "li",
        {},
        make("span", { textContent: customer.name }),
        make("button", {
          textContent: `Greet ${customer.name}`,
          onclick: () => say("Greeting sent."),
        }),
      ),
    ),
  );
}

async function search() {
  const turn = ++latest;
  const customers = await load(`/api/customers?q=${encodeURIComponent(find("#search").value)}`);
  if (isFixed("stale-search") && turn !== latest) return;
  show(customers);
}

find("#search").addEventListener("input", search);
find("#add").addEventListener("submit", (event) => {
  event.preventDefault();
  const customer = Object.fromEntries(new FormData(event.target));
  oldRequest("POST", "/api/customers", customer, (status) => {
    if (status !== 201) return;
    say("Customer added.");
    search();
  });
});
search();
