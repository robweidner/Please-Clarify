import { titles } from "@/lib/discovery/shared";
import { NextRequest, NextResponse } from "next/server";
import {
  randomBytes,
  randomInt,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { checkBotId } from "botid/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { trustedAddressHeader } from "@/lib/cloud/caller-address";
import { research, domain } from "@/lib/discovery/site";
import { nextStep, type Discussion } from "@/lib/discovery/engine";

export const maxDuration = 75;
const name = "cto_session";
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    email: z.string().trim().toLowerCase().email().max(254),
    site: z.string().max(270),
    context: z.string().trim().min(6).max(700),
  }),
  z.object({ action: z.literal("verify"), code: z.string().regex(/^\d{6}$/) }),
  z.object({
    action: z.literal("reply"),
    answer: z.string().trim().min(1).max(700),
    turn: z.number().int().min(0).max(2),
  }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("mail") }),
]);
type State = Discussion & {
  email: string;
  otp?: string;
  question?: string;
  choices?: string[];
  observation?: string;
  report?: string[];
  sent?: boolean;
};
function view(s: State) {
  return {
    site: s.site,
    turn: s.history.length,
    question: s.question,
    choices: s.choices,
    observation: s.observation,
    report: s.report,
    sent: s.sent,
    researched: !!s.evidence,
  };
}
const err = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });
export async function POST(req: NextRequest) {
  const model = process.env.DISCOVERY_MODEL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY,
    url = process.env.SUPABASE_URL;
  if (
    !process.env.OPENROUTER_API_KEY ||
    !model ||
    !key ||
    !url ||
    process.env.DISCOVERY_ENABLED !== "1"
  )
    return err(
      "Discovery isn’t open yet. The quick assessment is available.",
      503,
    );
  if (
    req.headers.get("origin") !== req.nextUrl.origin ||
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length")) > 6000
  )
    return err("Invalid request.", 403);
  try {
    if ((await checkBotId()).isBot)
      return err("Browser check failed. Please use the quick assessment.", 403);
    const input = schema.safeParse(await req.json());
    if (!input.success) return err("Check your entries and try again.");
    const a = input.data;
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const hash = (v: string) =>
      createHmac("sha256", key)
        .update("cto-v1:" + v)
        .digest("hex");
    const addr =
      req.headers.get(
        trustedAddressHeader({ VERCEL: process.env.VERCEL }) ||
          "x-vercel-forwarded-for",
      ) || "shared";
    async function take(k: string, cap: number, seconds = 3600) {
      const { data, error } = await db.rpc("discovery_take", {
        k: hash(k),
        cap,
        seconds,
      });
      if (error) throw Error("Storage unavailable");
      if (!data) throw Error("limit");
    }
    async function mail(payload: object) {
      const { data, error } = await db.functions.invoke("discovery-mail", {
        body: payload,
      });
      return !error && data?.sent === true;
    }
    await take("request" + addr, 100);
    if (a.action === "start") {
      let site: string;
      try {
        site = domain(a.site);
      } catch {
        return err("Use a public website domain, such as example.com.");
      }
      await take("send:" + addr, 8);
      await take("email:" + a.email, 1, 60);
      await take("hour:" + a.email, 4);
      await take("mail-day", 120, 86400);
      const secret = randomBytes(32).toString("hex"),
        id = hash(secret),
        code = randomInt(1000000).toString().padStart(6, "0");
      const state: State = {
        email: a.email,
        site,
        context: a.context,
        history: [],
        evidence: "",
        otp: hash(id + code),
      };
      const { error } = await db
        .from("discovery_sessions")
        .insert({ id, state });
      if (error) throw error;
      if (!(await mail({ id, to: a.email, code })))
        return err(
          "Email delivery failed. Wait a minute before trying again.",
          502,
        );
      const res = NextResponse.json({ verify: true });
      res.cookies.set(name, secret, {
        secure: true,
        httpOnly: true,
        sameSite: "strict",
        path: "/api/discovery",
        maxAge: 3600,
      });
      return res;
    }
    const token = req.cookies.get(name)?.value;
    if (!token) return err("Start again to get a new code.", 401);
    const id = hash(token);
    const { data: row, error } = await db
      .from("discovery_sessions")
      .select("state,revision")
      .eq("id", id)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (error) throw error;
    if (!row) return err("Session expired. Start again.", 401);
    const s: State = row.state;
    let revision = row.revision;
    async function save() {
      const { data, error } = await db
        .from("discovery_sessions")
        .update({
          state: s,
          revision: revision + 1,
          expires_at: new Date(Date.now() + 3600000).toISOString(),
        })
        .eq("id", id)
        .eq("revision", revision)
        .select("revision")
        .single();
      if (error || !data) throw Error("conflict");
      revision++;
    }
    if (a.action === "resume")
      return NextResponse.json(s.otp ? { verify: true } : view(s));
    if (s.otp) {
      if (a.action !== "verify") return err("Please verify your email.", 401);
      await take("tries:" + id, 5);
      if (!timingSafeEqual(Buffer.from(s.otp), Buffer.from(hash(id + a.code))))
        return err("Incorrect code. Check the most recent email.");
      delete s.otp;
      await save();
    } else if (a.action === "mail" && s.report) {
      await take("report:" + id, 3);
      const report = s.report.map((x, i) => titles[i] + "\n" + x).join("\n\n");
      if (!s.sent) {
        s.sent = await mail({ id, to: s.email, report });
        await save();
      }
      return NextResponse.json(view(s));
    } else if (
      a.action === "reply" &&
      s.question &&
      s.history.length === a.turn
    ) {
      s.history.push({ question: s.question, answer: a.answer });
      delete s.question;
      delete s.choices;
      delete s.observation;
      await save();
    } else if (a.action !== "retry" || s.question || s.report)
      return err("Refresh to see the latest question.", 409);
    await take("model:" + id, 7);
    await take("user:" + s.email, 12, 86400);
    await take("model-day", 200, 86400);
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: object) =>
          controller.enqueue(
            new TextEncoder().encode(JSON.stringify(event) + "\n"),
          );
        try {
          if (!s.history.length && !s.evidence) {
            emit({ status: "Reading the public homepage of " + s.site });
            s.evidence = await research(s.site).catch(() => "");
          }
          emit({
            status:
              s.history.length === 3
                ? "Writing your 30-day brief"
                : s.history.length
                  ? "Reviewing your answer"
                  : s.evidence
                    ? "Comparing the homepage with your description"
                    : "Homepage unavailable. Using your description.",
          });
          const { site, context, evidence, history } = s;
          Object.assign(
            s,
            await nextStep(model, { site, context, evidence, history }),
          );
          await save();
          if (s.report) {
            emit({ status: "Sending your brief to your verified email" });
            s.sent = await mail({
              id,
              to: s.email,
              report: s.report.map((x, i) => titles[i] + "\n" + x).join("\n\n"),
            }).catch(() => false);
            await save();
          }
          emit(view(s));
        } catch {
          emit({
            error:
              "We couldn’t finish this step. Resume to retry without repeating your answer.",
            recover: true,
          });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return e instanceof Error && e.message === "limit"
      ? err("Usage limit reached. Try later or use the free assessment.", 429)
      : err("Service unavailable. Please try again.", 503);
  }
}
