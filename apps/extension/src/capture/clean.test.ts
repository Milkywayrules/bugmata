import { expect, test } from "bun:test";
import { cleanAddress, cleanText, hideAll, hideFields, looksRandom, TypedValues } from "./clean.ts";

// Put together here, so that no scanner takes them for real ones.
const jwt = ["eyJhbGciOiJub25lIn0", "eyJzdWIiOiJwcmFjdGljZSJ9", "made-up-signature"].join(".");
const key = `ghp_${"a1B2".repeat(9)}`;

test.each([
  [`signed in with ${jwt}`, "signed in with [masked]"],
  [`half of one: ${jwt.slice(0, 15)}`, "half of one: [masked]"],
  [`uses ${key} now`, "uses [masked] now"],
  ["Authorization: Bearer abc.def-123456", "Authorization: [masked]"],
  ["Authorization: Token abcdef12", "Authorization: [masked]"],
  ["Cookie: a=1; sess=abc123def", "Cookie: [masked]"],
  ['{"authorization":"Token x","user":7}', '{"authorization":"[masked]","user":7}'],
  ['{"token":{"value":"a}b"},"user":7}', '{"token":[masked],"user":7}'],
  ['{"passwords":["hunter2","hunter3"]}', '{"passwords":[masked]}'],
  ['{"token":"ab\\"cd ef","user":7}', '{"token":"[masked]","user":7}'],
  ["dbpass=x1 userPwd=x2 bypass=yes", "dbpass=[masked] userPwd=[masked] bypass=yes"],
  ['["authorization","Token x1"]', '["authorization","[masked]"]'],
  ["postgres://user:p/w@ss@db/x", "postgres://[masked]@db/x"],
  ["[https://shop.example]password=hunter2", "[https://shop.example]password=[masked]"],
  ["https://shop.example/a)token: hunter2", "https://shop.example/a)token: [masked]"],
  ["https://x.example/?n=1)token: hunter2", "https://x.example/?n=[masked])token: [masked]"],
  ["https://x.example/?n=('a')&t=h", "https://x.example/?n=[masked]&t=[masked]"],
  ["https://x.example/?n=a'-b&phone=0812", "https://x.example/?n=[masked]&phone=[masked]"],
  ["https://x.example/o'brien/a?name=Jane", "https://x.example/o'brien/a?name=[masked]"],
  ["https://x.example/Foo_(bar)_b?name=Jane", "https://x.example/Foo_(bar)_b?name=[masked]"],
  ["https://x.example/a(1)b/reset/abc123xyz9", "https://x.example/a(1)b/reset/[masked]"],
  ["https://x.example/it's#name=Jane", "https://x.example/it's#[masked]"],
  ["https://me:p'hunter2zz@localhost/x", "https://[masked]@localhost/x"],
  ["https://x.example/c?t='10:30'&name=Jane", "https://x.example/c?t=[masked]&name=[masked]"],
  ["https://x.example/?q=(a)status:b&n=Jane", "https://x.example/?q=[masked]&n=[masked]"],
  ["https://x.example/?q=O'word:5&n=Jane", "https://x.example/?q=[masked]&n=[masked]"],
  ["'https://x.example'&token=hunter2", "'https://x.example'&token=[masked]"],
  ["{token: {value: 'a}hunter2'}, user: 7}", "{token: [masked], user: 7}"],
  ['{"token":{"v":"a\\\\","b":"}","c":"hunter2"},"user":7}', '{"token":[masked],"user":7}'],
  [
    String.raw`"{\"token\":{\"v\":\"a}hunter2\"},\"user\":7}"`,
    String.raw`"{\"token\":[masked],\"user\":7}"`,
  ],
  ["'https://x.example'&token=h?name=Jane", "'https://x.example'&token=[masked]"],
  [
    "GET https://x.example/users?filter[email][eq]=jane&phone=0812 404",
    "GET https://x.example/users?filter[email][eq]=[masked]&phone=[masked] 404",
  ],
  [
    "https://x.example/c?select=id,orders(id),notes(text)&phone=eq.0812",
    "https://x.example/c?select=[masked][masked])&phone=[masked]",
  ],
  ["https://x.example/a(b)(c)?name=Jane", "https://x.example/a(b)(c)?name=[masked]"],
  ["https://x.example/it'é?phone=0812", "https://x.example/it'é?phone=[masked]"],
  ["https://x.example/I(A='1',B='2')?q=Jane", "https://x.example/I(A='1',B='2')?q=[masked]"],
  ["fetch('https://x.example/a?q=1','POST')", "fetch('https://x.example/a?q=[masked][masked]')"],
  [
    "['https://x.example/a','https://x.example/b']",
    "['https://x.example/a','https://x.example/b']",
  ],
  ['["x-monkey","banana"] ["x-secret","b1"]', '["x-monkey","banana"] ["x-secret","[masked]"]'],
  [
    "GET /c?select=id,orders(id),notes(text)&phone=eq.0812 404",
    "GET /c?select=[masked][masked])&phone=[masked] 404",
  ],
  ["/c?id=in.(1,2)&email=eq.jane", "/c?id=[masked])&email=[masked]"],
  [
    "GET /login?next=https://x.example/cart&phone=0812&name=Jane 404",
    "GET /login?next=[masked] 404",
  ],
  ["{'path':'/login','password':'hu/nter?x'}", "{'path':'/login','password':'[masked]'}"],
  [
    "/a?k=v&https://x.example/c]token=h&m=Jane",
    "/a?k=[masked]&https://x.example/c]token=[masked]&m=[masked]",
  ],
  [
    "GET /odata/Customers('ALFKI')?phone=0812&name=Jane 404",
    "GET /odata/Customers('ALFKI')?phone=[masked]&name=[masked] 404",
  ],
  ["/I(A='1',B='2')?q=Jane", "/I(A='1',B='2')?q=[masked]"],
  ["[/login?next=a&phone=0812]", "[/login?next=[masked]&phone=[masked]]"],
  ["url:./a'?name=O'Brien end", "url:./a'?name=[masked] end"],
  ["postgres://me:Pa&ss=9kd@db.example/x", "postgres://[masked]@db.example/x"],
  ["users?id=5,token: hunter2", "users?id=[masked]: [masked]"],
  ["GET search?q=jane@x.example%20Jane%20Doe 500", "GET search?q=[masked] 500"],
  ["login?user=ann&password=Pa'ss9kd", "login?user=[masked]&password=[masked]"],
  ["users?email=jane@x.example,Jane-Doe", "users?email=[masked]"],
  ["/it'é/a?phone=0812", "/it'é/a?phone=[masked]"],
  ["/men's-shoes?phone=0812", "/men's-shoes?phone=[masked]"],
  ['["x-apikey","shop-live-1"]', '["x-apikey","[masked]"]'],
  ["passcode: hunter2", "passcode: [masked]"],
  ["pass=hunter2 db_pass: x1", "pass=[masked] db_pass: [masked]"],
  ["postgres://user:hunter2@db/x", "postgres://[masked]@db/x"],
  [
    "see https://x.example/s?q=O'Brien&phone=0812 (or 'https://x.example/a')",
    "see https://x.example/s?q=[masked]&phone=[masked] (or 'https://x.example/a')",
  ],
  ['{"access_token":"a b c","user":7}', '{"access_token":"[masked]","user":7}'],
  ["password = hunter2; next", "password = [masked]; next"],
  ['{\\"password\\":\\"x1\\"}', '{\\"password\\":\\"[masked]\\"}'],
  ["Kata sandi: rahasia1", "Kata sandi: [masked]"],
  ["PIN: 1234", "PIN: [masked]"],
  ['{"otpCode":"483920"}', '{"otpCode":"[masked]"}'],
  ['{"otpCode":483920,"user":7}', '{"otpCode":[masked],"user":7}'],
  ["otp_code=483920", "otp_code=[masked]"],
  ["verificationCode: 483920", "verificationCode: [masked]"],
  ["Verification code: 483920", "Verification code: [masked]"],
  ["One time code: 483920", "One time code: [masked]"],
  ["Card number: 4111 1111 1111 1111", "Card number: [masked]"],
  ["<td>Card number: 4111 1111 1111 1111</td>", "<td>Card number: [masked]</td>"],
  ["Card number: 4111 1111 1111 1111.", "Card number: [masked]."],
  ["<b>4111 1111 1111 1111 4111 1111 1111 1111</b>", "<b>[masked] [masked]</b>"],
  // A secret can start with digits that look like a card.
  ["token=4111111111111111abcdef", "token=[masked]"],
  ["sid=4111111111111111-s3cr3tvalue", "sid=[masked]"],
  ["password=4111111111111111!hunter2", "password=[masked]"],
  ["user siti-4111111111111111@mail.id", "user [masked]"],
  ["2FA code: 483920", "2FA code: [masked]"],
  ["Kode verifikasi: 483920", "Kode verifikasi: [masked]"],
  ["cvv2=123", "cvv2=[masked]"],
  ['{"session":"abc123"}', '{"session":"[masked]"}'],
  ["Mail to siti.rahma+qa@example.co.id today", "Mail to [masked] today"],
  ["Card 4000 0000 0000 7319 again", "Card 4000 0000 0000 7319 again"],
  ["Card 4111 1111 1111 1111 again", "Card [masked] again"],
  [`id ${"0f9a".repeat(8)}`, "id [masked]"],
  [
    "GET /api/users?email=x@y.id&page=2 failed",
    "GET /api/users?email=[masked]&page=[masked] failed",
  ],
  [
    "at pay (http://localhost:4700/checkout.js?v=3f:12:5)",
    "at pay (http://localhost:4700/checkout.js?v=[masked])",
  ],
  ["see https://me:pw@x.example/a#t", "see https://[masked]@x.example/a#[masked]"],
])("hides secrets in %j", (text, expected) => {
  expect(cleanText(text).text).toBe(expected);
});

test.each([
  "TypeError: Cannot read properties of null (reading 'code')",
  "Order 1003 was placed on 2027-01-12 at 10:15:30.123",
  "at handleSubmitCustomerForm (http://localhost:4700/assets/index-Bf3kD9aQ.js:12:5)",
  "request 123e4567-e89b-12d3-a456-426614174000 failed",
  "Total Rp200,000",
  '{"redis":"redis://localhost:6379"}',
  "at x (webpack://app/./node_modules/@babel/runtime/a.js:1:2)",
  "author: Sari, pinned: yes, tokenizer",
  "statusCode: 500, errorCode=E42, countryCode: ID, zipCode: 40115, promoCode=HEMAT",
  "Promo code: HEMAT, shipping: free, keyboard: us, tokenize: yes",
  "Authorization error: none, OTP failed: timeout, login failed: E42",
  "otpSent: yes, otpLength: 6, sessionTimeout=30",
  "node_modules/react-dom/cjs/react-dom-client.development.js",
  "btn-primary-large-with-icon-left-2",
  "Phone +62 812 3456 7890",
])("leaves %j as it is", (text) => {
  expect(cleanText(text)).toEqual({ text, urls: 0, secrets: 0 });
});

test.each([
  [
    "https://x.example/orders/1003?tab=notes#top",
    "https://x.example/orders/1003?tab=[masked]#[masked]",
  ],
  ["https://x.example/reset/k3J9-a", "https://x.example/reset/[masked]"],
  ["https://x.example/password/new", "https://x.example/password/new"],
  ["https://x.example/users/siti%40example.id/edit", "https://x.example/users/[masked]/edit"],
  [`https://x.example/files/${"aB3d".repeat(6)}`, "https://x.example/files/[masked]"],
  ["http://localhost:4700/customers", "http://localhost:4700/customers"],
  ["about:blank", "about:blank"],
])("cleans the address %s", (address, expected) => {
  expect(cleanAddress(address).text).toBe(expected);
  // The server masks again, and that must not change anything.
  expect(cleanAddress(expected)).toEqual({ text: expected, urls: 0 });
});

test("hides what was typed, wherever the page shows it again", () => {
  const typed = new TypedValues();
  const [name, note, password, word] = [{}, {}, {}, {}];
  const person = { person: true } as const;
  const page = { person: false } as const;
  typed.set(name, "Siti Rahma", false, person);
  typed.set(note, "gate 8842", false, person);
  typed.set(password, "abc", true, person);
  typed.set(word, "test", false, person);
  expect(cleanText("Delete siti rahma?", typed).text).toBe("Delete [masked]?");
  expect(cleanAddress("https://x.example/n/gate%208842", typed).text).toBe(
    "https://x.example/n/[masked]",
  );
  expect(cleanText("you sent abc", typed).text).toBe("you sent [masked]");
  // Too short and too common to be worth hiding.
  expect(cleanText("Run test", typed).text).toBe("Run test");
  // A page can clear a field first and send its text later.
  typed.set(name, "Budi Santoso", false, person);
  typed.set(name, "", false, page);
  expect(cleanText("Siti Rahma, Budi Santoso", typed).text).toBe("[masked], [masked]");
  // The label that said what it is can leave the page first.
  typed.set(password, "abc", false, page);
  expect(cleanText("you sent abc", typed).text).toBe("you sent [masked]");
});

test.each([
  ["Dewi Lestari", "Dewi Lestari×"],
  ["Dewi Lestari", "Dewi Lestarix"],
  ["Agus Salim", "Agus Salim,"],
  ["8500", "$8,500"],
  ["8,500", "8500"],
  ["8500", "8500g"],
  ["SW1A1AA", "SW1A 1AA"],
])("still hides %s when the page makes it %s", (before, after) => {
  const typed = new TypedValues();
  const field = {};
  typed.set(field, before, false, { person: true });
  // Read twice, because each message of the page does that.
  typed.set(field, before, false, { person: false });
  typed.set(field, after, false, { person: false });
  expect(cleanText(before, typed).text).toBe("[masked]");
});

test("hides a tag without the comma that ended it", () => {
  const typed = new TypedValues();
  const field = {};
  typed.set(field, "Rina Putri,", false, { person: true });
  typed.set(field, "", false, { person: false });
  expect(cleanText("added Rina Putri", typed).text).toBe("added [masked]");
});

test.each([true, false])("does not hide each part of a text (typed by a person: %s)", (person) => {
  const typed = new TypedValues();
  const type = (field: object, text: string) => {
    for (let at = 1; at <= text.length; at++)
      typed.set(
        field,
        text.slice(0, at),
        false,
        person ? { person } : { person, key: text[at - 1] },
      );
  };
  type({}, "support@shop.example");
  type({}, "2026-12-24");
  type({}, "invoice (late)");
  expect(cleanText("Send invoice", typed).text).toBe("Send invoice");
  expect(cleanText("Contact support", typed).text).toBe("Contact support");
  expect(cleanText("2026-11 failed", typed).text).toBe("2026-11 failed");
  expect(cleanText("on 2026-12-24", typed).text).toBe("on [masked]");
});

test("counts what it hid", () => {
  expect(cleanText(`${jwt} and a@b.example at https://x.example/?q=1`)).toMatchObject({
    urls: 1,
    secrets: 2,
  });
});

test("knows a random word from a long name", () => {
  expect(looksRandom("handleSubmitCustomerFormV2")).toBe(false);
  expect(looksRandom("xK9mP2qR7tY4wZ8nB3vC")).toBe(true);
});

test("is fast on hostile text", () => {
  const started = performance.now();
  for (const piece of ["a", "eyJ", "1 ", "a@", "/?", "password", '"\\', "-", "a.", "token="]) {
    cleanText(piece.repeat(5000 / piece.length));
  }
  expect(performance.now() - started).toBeLessThan(500);
});

test("hides the values of fields, whatever a page puts there", () => {
  expect(hideAll("Remove Jane Private", ["Jane Private"]).text).toBe("Remove [masked]");
  expect(hideAll("Save all changes, a", ["a"]).text).toBe("Save all changes, [masked]");
  expect(hideAll("删除李明的订单", ["李明"]).text).toBe("删除[masked]的订单");
  expect(hideFields(`Note ${"long ".repeat(2000)}`, ["long ".repeat(2000).trim()])).toEqual({
    text: "Note [masked]",
    count: 1,
  });
  expect(hideFields("Note Jane Private lives at", ["Jane Private lives at Jalan 1"]).text).toBe(
    "Note [masked]",
  );
  expect(hideAll("half \ud800 here", ["\ud800", "x".repeat(3_000_000)]).count).toBe(0);
});

test("stays fast on a text that a page made to be slow", () => {
  const start = performance.now();
  for (const part of ["(')", ",b='", "=')", "(/", "=/", "?a=", "'/a", "&a", "https://x?')"]) {
    cleanText(`/a='${part.repeat(1000)}`);
  }
  expect(performance.now() - start).toBeLessThan(1000);
});
