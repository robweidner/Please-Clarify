import { field, normalizeQuestionsInput } from "@/lib/core/schema";

export type Profile = {
  site: string;
  supabase?: boolean;
  topic: "analytics" | "consulting" | "planning" | "design";
};
export type Question = { prompt: string; options: string[] };
export type Suggestion = Question & { next: Question[] };

export function question(prompt: string, options: string[] = []): Question {
  return { prompt, options };
}

function suggest(prompt: string, options: string[], ...next: Question[]): Suggestion {
  return { prompt, options, next };
}

// Keep credentials, paths and query strings out of the company lookup and default sender.
export function publicCompany(input: string) {
  const text = input.trim();
  if (!/[:/?#@]/.test(text)) return text;
  try {
    const url = new URL(text.includes("://") ? text : "https://" + text);
    return /^https?:$/.test(url.protocol) ? url.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

export function topicFor(text: string): Profile["topic"] | null {
  if (/\b(analytics|analyst|observability|supabase|data|metrics|dashboards?)\b/i.test(text)) return "analytics";
  if (
    /\b(consult\w*|advisor|advise|coach\w*|fractional|agency|accountan\w*|cto|ceo|founder|engineer\w*|developer)\b/i.test(
      text,
    )
  )
    return "consulting";
  if (/\b(design\w*|architect\w*|creative|branding|photograph\w*)\b/i.test(text)) return "design";
  if (/\b(trip\w*|vacation\w*|part(y|ies)|family|dinner|event\w*|wedding\w*|travel\w*|weekend)\b/i.test(text))
    return "planning";
  return null;
}

const owner = question("Who should we check with before we make a final decision?", [
  "Me",
  "Someone on my team",
  "We’ll decide together",
]);
const date = question("When do you need this?", ["This week", "This month", "The timing is flexible"]);
const priority = question("If we have to make a tradeoff, what matters most?", [
  "The deadline",
  "The budget",
  "The full scope",
]);
const example = question("Can you share an example of what a good result looks like?");
const constraints = question("What’s one thing we should avoid?");
const decision = question("Which decision should this help you make?");
const sourceCheck = question("Which existing report should we compare the result with?");
const exceptions = question("Which accounts should we leave out?", [
  "Test accounts",
  "Staff and test accounts",
  "Include everyone",
]);

const metrics = {
  label: "How they define a metric",
  questions: [
    suggest(
      "What counts as an active user for your team?",
      ["Signing in", "Completing a key action", "Making a purchase"],
      question("How far back should we look for that activity?", ["One day", "Seven days", "Thirty days"]),
      exceptions,
    ),
    suggest(
      "When does a customer count as paying?",
      ["At checkout", "When the first payment clears", "After the refund window closes"],
      question("How should we count a customer with several subscriptions?", [
        "Once per customer",
        "Once per subscription",
      ]),
      sourceCheck,
    ),
    suggest(
      "Which number do you want to trust first?",
      ["Active users", "Paying customers", "Recurring revenue"],
      decision,
      sourceCheck,
    ),
  ],
};
const sources = {
  label: "Which data source to trust",
  questions: [
    suggest(
      "If the app and billing system disagree, which total should we use?",
      ["The app", "The billing system", "Flag the difference"],
      sourceCheck,
      owner,
    ),
    suggest(
      "Which environment should the first report cover?",
      ["Production only", "Staging first", "Both, shown separately"],
      exceptions,
      sourceCheck,
    ),
    suggest(
      "Which date should we use to count a sale?",
      ["Order date", "Payment date", "Settlement date"],
      question("Which time zone sets the end of your reporting day?"),
      sourceCheck,
    ),
  ],
};
const alerts = {
  label: "When to flag a problem",
  questions: [
    suggest(
      "Which change should trigger our first alert?",
      ["Slow queries", "Rising costs", "Low storage space"],
      question("When should we notify you?", ["Right away", "If it lasts 15 minutes", "In a daily summary"]),
      owner,
    ),
    suggest(
      "Which project should we monitor first?",
      ["The production app", "The reporting database", "A test project"],
      question("Which service slows down first when you get busy?"),
      question("When is your busiest hour?"),
    ),
  ],
};
const goals = {
  label: "What a good outcome looks like",
  questions: [
    suggest(
      "What would make the first month a win?",
      ["A clear plan", "A working first version", "Less manual work"],
      example,
      date,
    ),
    suggest(
      "What should we tackle first?",
      ["A recurring bottleneck", "An upcoming launch", "A decision we’re stuck on"],
      constraints,
      owner,
    ),
  ],
};
const approval = {
  label: "Who makes the final call",
  questions: [
    suggest(
      "Who signs off on the finished work?",
      ["I do", "My team lead", "Several people"],
      date,
      question("Who should see the first draft?"),
    ),
    suggest(
      "What do you need before you can approve the work?",
      ["A demo", "A cost estimate", "A written proposal"],
      owner,
      example,
    ),
  ],
};
const scope = {
  label: "What’s in scope",
  questions: [
    suggest("Where would you like my help?", ["Advice only", "Doing the work", "Both"], priority, date),
    suggest(
      "What has to be ready for the first release?",
      ["A prototype", "A pilot for one team", "Something everyone can use"],
      constraints,
      priority,
    ),
  ],
};
const plans = {
  label: "When everyone is free",
  questions: [
    suggest(
      "Which day works best for you?",
      ["Friday", "Saturday", "Sunday"],
      question("What time could you get there?"),
      question("Who else is coming with you?"),
    ),
    suggest(
      "How flexible are your dates?",
      ["They’re fixed", "A day either way", "Any weekend"],
      question("Which dates should we avoid?"),
      question("How much notice do you need?"),
    ),
  ],
};
const preferences = {
  label: "What people would enjoy",
  questions: [
    suggest(
      "What sounds good to you?",
      ["Something outdoors", "A meal together", "A quiet day in"],
      question("What time works best?"),
      question("Anything we should plan around?"),
    ),
    suggest(
      "How much would you like to plan ahead?",
      ["Book everything", "Pick one activity", "Keep it open"],
      question("Is there anything you really want to do?"),
      date,
    ),
  ],
};

export function interview(role: string, profile: Profile | null) {
  const topic = profile?.topic ?? topicFor(role);
  if (topic === "analytics") {
    const technical = /\b(cto|technical|developer|engineer\w*|architect|infrastructure)\b/i.test(role);
    const database = profile?.supabase ? "Supabase" : "their database";
    return {
      prompt: technical
        ? `When a client connects ${database}, what do you still have to ask?`
        : "A client asks for their first dashboard. What do you usually need to clarify?",
      paths: technical ? [sources, alerts, metrics] : [metrics, sources, alerts],
    };
  }
  if (topic === "planning")
    return { prompt: "When you make plans, what do you keep having to ask about?", paths: [plans, preferences] };
  if (topic === "design")
    return {
      prompt: "What do you usually need from a client before you start a design?",
      paths: [
        {
          label: "A sense of their style",
          questions: [
            suggest(
              "Which direction feels most like you?",
              ["Simple and understated", "Bold and playful", "Warm and natural"],
              example,
              constraints,
            ),
            suggest(
              "What should we keep from the current design?",
              ["The colors", "The layout", "Start fresh"],
              constraints,
              owner,
            ),
          ],
        },
        approval,
        scope,
      ],
    };
  if (topic === "consulting")
    return { prompt: "What do you find yourself asking every new client about?", paths: [goals, scope, approval] };
  return {
    prompt: "What do you keep having to clarify with people?",
    paths: [goals, approval, plans, preferences],
  };
}

// Keep internal answers, rejected alternatives and contact details out of the live clarification.
export function makeRequest(asker: string, questions: Question[]) {
  return {
    source: "api",
    brand_variant: "please-clarify",
    asker: field(asker, 100),
    questions: normalizeQuestionsInput(questions.map(({ prompt, options }) => ({ prompt, options }))),
  };
}
