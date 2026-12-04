import assert from "node:assert/strict";
import { test } from "node:test";
import { EVERYONE, applyCommand, parseBody, pingReason, pingsIn, plainText, roleToken, userToken } from "../chatPings.js";

const ME = "11111111-1111-4111-8111-111111111111";
const DANA = "22222222-2222-4222-8222-222222222222";
const DAN = "33333333-3333-4333-8333-333333333333";
const members = [
  { userId: ME, name: "Matt Jacob", email: "matt@example.com", role: "CEO" },
  { userId: DANA, name: "Dana Smith", email: "dana@example.com", role: "MENTOR" },
  { userId: DAN, name: "Dan Lee", email: "dan@example.com", role: "MEMBER" },
];
const run = (text) => applyCommand(text, { members, meId: ME });

test("plain messages pass through", () => {
  assert.deepEqual(run("  hello team "), { body: "hello team" });
  assert.deepEqual(run("/shrug ok"), { body: "/shrug ok" });
});

test("/pingme pings the sender", () => {
  assert.deepEqual(run("/pingme check the invoice"), { body: `${userToken(ME)} check the invoice` });
  assert.deepEqual(run("/pingme"), { body: userToken(ME) });
});

test("/ping finds a member by full name, first name or email", () => {
  assert.deepEqual(run("/ping @Dana Smith see the brief"), { body: `${userToken(DANA)} see the brief` });
  assert.deepEqual(run("/ping dana smith"), { body: userToken(DANA) });
  assert.deepEqual(run("/ping dan@example.com hi"), { body: `${userToken(DAN)} hi` });
  // "Dan Lee" is the full name that matches, not "Dana".
  assert.deepEqual(run("/ping Dan Lee hi"), { body: `${userToken(DAN)} hi` });
  assert.deepEqual(run("/ping smith hi"), { body: `${userToken(DANA)} hi` });
});

test("/ping explains ambiguous or unknown names", () => {
  assert.match(run("/ping da hi").error, /More than one/);
  assert.match(run("/ping zed hi").error, /No one called "zed"/);
  assert.match(run("/ping").error, /Say who/);
});

test("/pingrole takes singular, plural and the + for and above", () => {
  assert.deepEqual(run("/pingrole mentors review please"), { body: `${roleToken("MENTOR")} review please` });
  assert.deepEqual(run("/pingrole Mentor+ review"), { body: `${roleToken("MENTOR", true)} review` });
  assert.deepEqual(run("/pingrole co-ceo"), { body: roleToken("CO_CEO") });
  assert.match(run("/pingrole wizards").error, /isn't a role/);
});

test("/everyone", () => {
  assert.deepEqual(run("/everyone standup in 5"), { body: `${EVERYONE} standup in 5` });
});

test("pings are read back out of a body", () => {
  const body = `${userToken(DANA)} and ${roleToken("MANAGER", true)} and ${EVERYONE} ${userToken(DANA)}`;
  assert.deepEqual(pingsIn(body), { users: [DANA], roles: [{ role: "MANAGER", andAbove: true }], everyone: true });
  assert.equal(parseBody("no pings <@nope>").length, 1);
});

test("pingReason picks the most specific reason", () => {
  const body = `${roleToken("MENTOR", true)} ${userToken(DAN)}`;
  assert.equal(pingReason(body, { userId: DAN, role: "MEMBER" }), "you");
  assert.equal(pingReason(body, { userId: DANA, role: "MENTOR" }), "role");
  assert.equal(pingReason(body, { userId: ME, role: "CEO" }), "role");
  assert.equal(pingReason(roleToken("MENTOR"), { userId: ME, role: "CEO" }), null);
  assert.equal(pingReason(EVERYONE, { userId: DAN, role: "MEMBER" }), "everyone");
});

test("plainText swaps tokens for names", () => {
  const nameOf = (id) => members.find((m) => m.userId === id)?.name;
  assert.equal(plainText(`${userToken(DANA)} hi ${roleToken("MENTOR", true)}`, nameOf), "@Dana Smith hi @Mentor+");
});
