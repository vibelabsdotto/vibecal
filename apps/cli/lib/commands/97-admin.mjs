import { UsageError } from "../errors.mjs";
import { defineCommand } from "../registry.mjs";
import { readPasswordFromStdin } from "../token-input.mjs";

const ROLES = ["admin", "user"];
const day = (iso) => (iso ? iso.slice(0, 10) : "");
const yes = (value) => (value ? "yes" : "-");

function signIn(user) {
  const methods = [user.hasPassword && "password", user.googleSignInLinked && "google"].filter(Boolean);
  return methods.join(",") || "none";
}

function userTable(ctx, items) {
  return ctx.table(items, [
    { key: "name", label: "NAME" },
    { key: "email", label: "EMAIL" },
    { key: "username", label: "USERNAME" },
    { key: "role", label: "ROLE" },
    { key: "signIn", label: "SIGN-IN", format: (_v, row) => signIn(row) },
    { key: "calendarConnected", label: "CALENDAR", format: yes },
    { key: "upcomingBookings", label: "UPCOMING" },
    { key: "createdAt", label: "CREATED", format: day },
    { key: "id", label: "ID" },
  ]);
}

function userLines(ctx, user) {
  return ctx.keyValues([
    ["name", user.name],
    ["email", user.email],
    ["username", user.username],
    ["role", user.role],
    ["sign-in", signIn(user)],
    ["calendar", user.calendarConnected ? "connected" : "not connected"],
    ["upcoming", String(user.upcomingBookings)],
    ["id", user.id],
  ]);
}

/** Finds a user by id or email (case-insensitive) via the admin list. */
async function resolveUser(client, ref) {
  const { items } = await client.get("/admin/users");
  const needle = ref.toLowerCase();
  const user = items.find((u) => u.id === ref || u.email.toLowerCase() === needle);
  if (!user) throw new UsageError(`No user with id or email "${ref}". See: vibecal admin users list`);
  return user;
}

const settingsText = (settings) => `Public registration: ${settings.signupOpen ? "open" : "closed"}`;

export default [
  defineCommand({
    name: "admin users list",
    summary: "List all accounts of the instance (admin token required)",
    example: "vibecal admin users list --json",
    async run(ctx) {
      const data = await ctx.client().get("/admin/users");
      ctx.print(data, userTable(ctx, data.items));
    },
  }),
  defineCommand({
    name: "admin users create",
    summary: "Create an account, also while registration is closed; without a password the person signs in with Google",
    usage: "admin users create --name <n> --email <e> [--role admin|user] [--password-stdin]",
    example: 'vibecal admin users create --name "Grace Hopper" --email grace@example.com --role user',
    flags: {
      name: { type: "string", required: true, description: "Display name" },
      email: { type: "string", required: true, description: "Email address (also the Google account to sign in with)" },
      role: { type: "string", choices: ROLES, default: "user", description: "Role of the new account" },
      "password-stdin": { type: "boolean", description: "Read a password (8–128 characters) from stdin" },
    },
    async run(ctx) {
      const body = { name: ctx.flags.name, email: ctx.flags.email };
      if (ctx.flags.role !== undefined) body.role = ctx.flags.role;
      if (ctx.flags["password-stdin"] === true) body.password = await readPasswordFromStdin();
      const user = await ctx.client().post("/admin/users", body);
      ctx.print(user, [
        `Created ${user.role} ${user.name} <${user.email}> (/${user.username}).`,
        user.hasPassword ? "Signs in with email and password." : "No password: signs in with Google using this email.",
      ]);
    },
  }),
  defineCommand({
    name: "admin users update",
    summary: "Change the name or role of an account (the last admin cannot be demoted)",
    usage: "admin users update <id|email> [--name <n>] [--role admin|user]",
    example: "vibecal admin users update grace@example.com --role admin",
    args: [{ name: "ref", required: true, description: "User id or email" }],
    flags: {
      name: { type: "string", description: "New display name" },
      role: { type: "string", choices: ROLES, description: "New role" },
    },
    async run(ctx) {
      const body = {};
      if (ctx.flags.name !== undefined) body.name = ctx.flags.name;
      if (ctx.flags.role !== undefined) body.role = ctx.flags.role;
      if (Object.keys(body).length === 0) throw new UsageError("Nothing to update. Pass --name and/or --role.");
      const client = ctx.client();
      const user = await resolveUser(client, ctx.args.ref);
      const updated = await client.patch(`/admin/users/${encodeURIComponent(user.id)}`, body);
      ctx.print(updated, userLines(ctx, updated));
    },
  }),
  defineCommand({
    name: "admin users delete",
    summary: "Delete an account with all its event types, schedules, bookings and tokens; disconnects its Google Calendar",
    usage: "admin users delete <id|email> --yes",
    example: "vibecal admin users delete grace@example.com --yes",
    destructive: true,
    args: [{ name: "ref", required: true, description: "User id or email" }],
    async run(ctx) {
      const client = ctx.client();
      const user = await resolveUser(client, ctx.args.ref);
      await ctx.confirm(`Delete ${user.name} <${user.email}> with ${user.upcomingBookings} upcoming booking(s) and all their data?`);
      await client.delete(`/admin/users/${encodeURIComponent(user.id)}`);
      ctx.print({ deleted: true, id: user.id }, `Deleted ${user.name} <${user.email}>.`);
    },
  }),
  defineCommand({
    name: "admin settings get",
    summary: "Show instance settings (public registration open or closed)",
    example: "vibecal admin settings get --json",
    async run(ctx) {
      const settings = await ctx.client().get("/admin/settings");
      ctx.print(settings, settingsText(settings));
    },
  }),
  defineCommand({
    name: "admin settings set",
    summary: "Open or close public registration (email and Google sign-up of new accounts)",
    usage: "admin settings set --signup open|closed",
    example: "vibecal admin settings set --signup closed",
    flags: { signup: { type: "string", required: true, choices: ["open", "closed"], description: "open = anyone may register, closed = only admins create accounts" } },
    async run(ctx) {
      const settings = await ctx.client().patch("/admin/settings", { signupOpen: ctx.flags.signup === "open" });
      ctx.print(settings, settingsText(settings));
    },
  }),
];
