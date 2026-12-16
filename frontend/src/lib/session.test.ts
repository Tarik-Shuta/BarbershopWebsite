import { expect, test, vi } from "vitest";
import { mockApi } from "../test/api.ts";
import { getSnapshot, logout, saveSession, type SessionUser } from "./session.ts";

const user: SessionUser = { id: "u1", name: "Amar", email: "amar@example.com", phone: "+38761123456", role: "CUSTOMER", barberName: null };

test("logging out clears the session", async () => {
  saveSession(user);
  mockApi({ "POST /auth/logout": {} });
  expect(await logout()).toBe(true);
  expect(getSnapshot().user).toBeNull();
});

test("a logout the server refused or never received keeps the session", async () => {
  saveSession(user);
  mockApi({ "POST /auth/logout": { status: 500 } });
  expect(await logout()).toBe(false);
  expect(getSnapshot().user).toEqual(user);

  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
  expect(await logout()).toBe(false);
  expect(getSnapshot().user).toEqual(user);
});
