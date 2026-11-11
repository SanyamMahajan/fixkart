import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { one, q } from "./db";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, "hex"), 64), Buffer.from(hash, "hex"));
}

const COOKIE = "fk_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function startSession(req: Request, res: Response, userId: string) {
  const token = randomBytes(32).toString("hex");
  await q("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2, now() + make_interval(secs => $3))", [hashToken(token), userId, MAX_AGE_SECONDS]);
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE_SECONDS}${req.secure ? "; Secure" : ""}`);
}

const readToken = (req: Request) => req.headers.cookie?.match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]+)`))?.[1];

export async function endSession(req: Request, res: Response) {
  const token = readToken(req);
  if (token) await q("DELETE FROM sessions WHERE token_hash=$1", [hashToken(token)]);
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (token) {
    (req as any).user = await one(
      `SELECT u.id, u.email, u.name, u.phone, u.role, u.status FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash=$1 AND s.expires_at > now() AND u.status='active'`,
      [hashToken(token)],
    );
  }
  next();
}

export const requireRole = (...roles: string[]) => (req: Request, _res: Response, next: NextFunction) => {
  const user = (req as any).user;
  if (!user) throw new HttpError(401, "Please sign in");
  if (roles.length && !roles.includes(user.role)) throw new HttpError(403, "You do not have access to this");
  next();
};
