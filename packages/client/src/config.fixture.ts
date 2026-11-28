// Test helper only (not part of the CLI bundle): a configuration as `setup` saves it.
import type { Config } from "./config.js";

export const SERVER = "https://usage.example.com";

/** A set-up machine whose token is bound to `serverUrl` and its email, as `setup` leaves it. */
export const boundConfig = (serverUrl: string = SERVER): Config => ({
  serverUrl,
  name: "Ann",
  email: "ann@example.com",
  token: "tok-SECRET-bound",
  tokenServerUrl: serverUrl,
  tokenEmail: "ann@example.com",
});
