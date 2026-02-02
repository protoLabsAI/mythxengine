/**
 * Mystery/Investigation Mode Tools
 *
 * Tools for tracking investigations, evidence, hypotheses, and null results.
 * Based on Alexandrian principles: Three Clue Rule and hypothesis testing.
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Investigation status
const INVESTIGATION_STATUS = ["active", "solved", "cold", "abandoned"] as const;

// Hypothesis status
const _HYPOTHESIS_STATUS = ["active", "confirmed", "refuted", "abandoned"] as const;

// Test result
const TEST_RESULTS = ["untested", "supports", "refutes", "inconclusive"] as const;

/**
 * Investigation structure stored in session
 */
interface Investigation {
  id: string;
  name: string;
  status: typeof INVESTIGATION_STATUS[number];

  truth: {
    summary: string;
    perpetrator?: string;
    motive?: string;
    method?: string;
    keyFacts: string[];
  };

  evidence: Array<{
    id: string;
    description: string;
    source: string;
    discoveredAt: GameTime;
    connects?: string[];
    interpretation?: string;
    isRedHerring?: boolean;
  }>;

  hypotheses: Array<{
    id: string;
    statement: string;
    status: typeof _HYPOTHESIS_STATUS[number];
    supportingEvidence: string[];
    contradictingEvidence: string[];
    tests: Array<{
      description: string;
      result?: typeof TEST_RESULTS[number];
    }>;
  }>;

  nullResults: Array<{
    search: string;
    location?: string;
    timestamp: GameTime;
    meaning: string;
  }>;

  openQuestions: string[];
  situationIds: string[];
}

// Input schemas
const StartInvestigationInput = z.object({
  sessionId: z.string(),
  name: z.string(),
  truth: z.object({
    summary: z.string(),
    perpetrator: z.string().optional(),
    motive: z.string().optional(),
    method: z.string().optional(),
    keyFacts: z.array(z.string()),
  }),
  situationIds: z.array(z.string()).optional(),
  openQuestions: z.array(z.string()).optional(),
});

const AddEvidenceInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
  description: z.string(),
  source: z.string(),
  connects: z.array(z.string()).optional(),
  isRedHerring: z.boolean().optional(),
});

const AddHypothesisInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
  statement: z.string(),
  supportingEvidence: z.array(z.string()).optional(),
});

const TestHypothesisInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
  hypothesisId: z.string(),
  test: z.string(),
  result: z.enum(TEST_RESULTS),
});

const RecordNullResultInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
  search: z.string(),
  location: z.string().optional(),
  meaning: z.string(),
});

const GetInvestigationInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
});

const SuggestNextStepsInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
});

const UpdateInvestigationStatusInput = z.object({
  sessionId: z.string(),
  investigationId: z.string(),
  status: z.enum(INVESTIGATION_STATUS),
});

/**
 * Format game time
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

/**
 * Get investigations from session
 */
function getInvestigations(session: { worldState: Record<string, unknown> }): Investigation[] {
  return (session.worldState.investigations as Investigation[]) || [];
}

/**
 * Save investigations to session
 */
function saveInvestigations(session: { worldState: Record<string, unknown> }, investigations: Investigation[]): void {
  session.worldState.investigations = investigations;
}

/**
 * start_investigation tool
 */
export const startInvestigationTool: MCPToolEntry = {
  name: "start_investigation",
  description: "Begin tracking a mystery. Define the truth (GM-only) to enable hypothesis testing.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      name: { type: "string", description: "Investigation name" },
      truth: {
        type: "object",
        properties: {
          summary: { type: "string", description: "What actually happened" },
          perpetrator: { type: "string", description: "Who did it" },
          motive: { type: "string", description: "Why they did it" },
          method: { type: "string", description: "How they did it" },
          keyFacts: { type: "array", items: { type: "string" }, description: "Key facts to discover" },
        },
        required: ["summary", "keyFacts"],
      },
      situationIds: { type: "array", items: { type: "string" }, description: "Related situation IDs" },
      openQuestions: { type: "array", items: { type: "string" }, description: "Initial questions to answer" },
    },
    required: ["sessionId", "name", "truth"],
  },
  handler: async (args: unknown) => {
    const input = StartInvestigationInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);

    // Generate ID
    const id = `investigation:${input.name.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;

    // Check for duplicate
    if (investigations.some(i => i.name === input.name)) {
      throw new Error(`Investigation '${input.name}' already exists`);
    }

    const investigation: Investigation = {
      id,
      name: input.name,
      status: "active",
      truth: input.truth,
      evidence: [],
      hypotheses: [],
      nullResults: [],
      openQuestions: input.openQuestions || [],
      situationIds: input.situationIds || [],
    };

    investigations.push(investigation);
    saveInvestigations(session, investigations);
    await sessionManager.save(session);

    return {
      message: `Investigation '${input.name}' started`,
      investigation: {
        id: investigation.id,
        name: investigation.name,
        status: investigation.status,
        keyFactsToDiscover: input.truth.keyFacts.length,
        openQuestions: investigation.openQuestions,
      },
      tip: "Players don't see the 'truth' - use it to evaluate hypotheses and guide clue placement.",
    };
  },
};

/**
 * add_evidence tool
 */
export const addEvidenceTool: MCPToolEntry = {
  name: "add_evidence",
  description: "Record evidence discovered during investigation.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
      description: { type: "string", description: "What was found" },
      source: { type: "string", description: "Where/how it was found" },
      connects: { type: "array", items: { type: "string" }, description: "Other evidence IDs this connects to" },
      isRedHerring: { type: "boolean", description: "GM flag: is this misleading?" },
    },
    required: ["sessionId", "investigationId", "description", "source"],
  },
  handler: async (args: unknown) => {
    const input = AddEvidenceInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    const evidenceId = `evidence-${investigation.evidence.length + 1}`;

    investigation.evidence.push({
      id: evidenceId,
      description: input.description,
      source: input.source,
      discoveredAt: { ...session.gameTime },
      connects: input.connects,
      isRedHerring: input.isRedHerring,
    });

    saveInvestigations(session, investigations);
    await sessionManager.save(session);

    return {
      message: "Evidence recorded",
      evidence: {
        id: evidenceId,
        description: input.description,
        source: input.source,
        discoveredAt: formatGameTime(session.gameTime),
      },
      totalEvidence: investigation.evidence.length,
    };
  },
};

/**
 * add_hypothesis tool
 */
export const addHypothesisTool: MCPToolEntry = {
  name: "add_hypothesis",
  description: "Record a player theory about the mystery.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
      statement: { type: "string", description: "The hypothesis (e.g., 'The butler did it')" },
      supportingEvidence: { type: "array", items: { type: "string" }, description: "Evidence IDs that support this" },
    },
    required: ["sessionId", "investigationId", "statement"],
  },
  handler: async (args: unknown) => {
    const input = AddHypothesisInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    const hypothesisId = `hypothesis-${investigation.hypotheses.length + 1}`;

    investigation.hypotheses.push({
      id: hypothesisId,
      statement: input.statement,
      status: "active",
      supportingEvidence: input.supportingEvidence || [],
      contradictingEvidence: [],
      tests: [],
    });

    saveInvestigations(session, investigations);
    await sessionManager.save(session);

    // Check if hypothesis aligns with truth
    const truth = investigation.truth;
    const statementLower = input.statement.toLowerCase();
    let alignmentHint = "";

    if (truth.perpetrator && statementLower.includes(truth.perpetrator.toLowerCase())) {
      alignmentHint = "This hypothesis touches on the truth.";
    } else if (truth.motive && statementLower.includes(truth.motive.toLowerCase())) {
      alignmentHint = "This hypothesis relates to the motive.";
    } else if (truth.method && statementLower.includes(truth.method.toLowerCase())) {
      alignmentHint = "This hypothesis relates to the method.";
    }

    return {
      message: "Hypothesis recorded",
      hypothesis: {
        id: hypothesisId,
        statement: input.statement,
        status: "active",
        supportingEvidence: input.supportingEvidence || [],
      },
      totalHypotheses: investigation.hypotheses.length,
      gmNote: alignmentHint || undefined,
    };
  },
};

/**
 * test_hypothesis tool
 */
export const testHypothesisTool: MCPToolEntry = {
  name: "test_hypothesis",
  description: "Record the result of testing a hypothesis. Supports the 'null result' principle.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
      hypothesisId: { type: "string", description: "Hypothesis ID" },
      test: { type: "string", description: "What was done to test it" },
      result: {
        type: "string",
        enum: TEST_RESULTS,
        description: "Result: supports, refutes, or inconclusive",
      },
    },
    required: ["sessionId", "investigationId", "hypothesisId", "test", "result"],
  },
  handler: async (args: unknown) => {
    const input = TestHypothesisInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    const hypothesis = investigation.hypotheses.find(h => h.id === input.hypothesisId);
    if (!hypothesis) {
      throw new Error(`Hypothesis not found: ${input.hypothesisId}`);
    }

    // Add test result
    hypothesis.tests.push({
      description: input.test,
      result: input.result,
    });

    // Update hypothesis status based on results
    const supports = hypothesis.tests.filter(t => t.result === "supports").length;
    const refutes = hypothesis.tests.filter(t => t.result === "refutes").length;

    if (refutes >= 2 || (refutes >= 1 && supports === 0)) {
      hypothesis.status = "refuted";
    } else if (supports >= 3 && refutes === 0) {
      hypothesis.status = "confirmed";
    }

    saveInvestigations(session, investigations);
    await sessionManager.save(session);

    return {
      message: `Hypothesis test recorded: ${input.result}`,
      hypothesis: {
        id: hypothesis.id,
        statement: hypothesis.statement,
        status: hypothesis.status,
        testCount: hypothesis.tests.length,
        supports,
        refutes,
      },
      tip: input.result === "refutes"
        ? "Null results help players eliminate false theories - this is good investigation design."
        : undefined,
    };
  },
};

/**
 * record_null_result tool
 */
export const recordNullResultTool: MCPToolEntry = {
  name: "record_null_result",
  description: "Log a search that found nothing. Critical for hypothesis testing.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
      search: { type: "string", description: "What they searched for" },
      location: { type: "string", description: "Where they searched" },
      meaning: { type: "string", description: "GM note: why nothing was found" },
    },
    required: ["sessionId", "investigationId", "search", "meaning"],
  },
  handler: async (args: unknown) => {
    const input = RecordNullResultInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    investigation.nullResults.push({
      search: input.search,
      location: input.location,
      timestamp: { ...session.gameTime },
      meaning: input.meaning,
    });

    saveInvestigations(session, investigations);
    await sessionManager.save(session);

    return {
      message: "Null result recorded",
      nullResult: {
        search: input.search,
        location: input.location,
        timestamp: formatGameTime(session.gameTime),
      },
      totalNullResults: investigation.nullResults.length,
      principle: "Null results are valuable - they help players eliminate false theories and narrow their focus.",
    };
  },
};

/**
 * get_investigation_status tool
 */
export const getInvestigationStatusTool: MCPToolEntry = {
  name: "get_investigation_status",
  description: "Get the current state of an investigation including evidence, hypotheses, and progress.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
    },
    required: ["sessionId", "investigationId"],
  },
  handler: async (args: unknown) => {
    const input = GetInvestigationInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    // Calculate progress (how many key facts have been discovered)
    const keyFactsDiscovered = investigation.truth.keyFacts.filter(fact => {
      const factLower = fact.toLowerCase();
      return investigation.evidence.some(e =>
        e.description.toLowerCase().includes(factLower) ||
        factLower.includes(e.description.toLowerCase())
      );
    });

    return {
      id: investigation.id,
      name: investigation.name,
      status: investigation.status,

      progress: {
        keyFactsTotal: investigation.truth.keyFacts.length,
        keyFactsHinted: keyFactsDiscovered.length,
        evidenceCount: investigation.evidence.length,
        hypothesesActive: investigation.hypotheses.filter(h => h.status === "active").length,
        hypothesesRefuted: investigation.hypotheses.filter(h => h.status === "refuted").length,
        nullResultsCount: investigation.nullResults.length,
      },

      evidence: investigation.evidence.map(e => ({
        id: e.id,
        description: e.description,
        source: e.source,
        discoveredAt: formatGameTime(e.discoveredAt),
      })),

      hypotheses: investigation.hypotheses.map(h => ({
        id: h.id,
        statement: h.statement,
        status: h.status,
        testCount: h.tests.length,
      })),

      openQuestions: investigation.openQuestions,

      // GM-only section
      gmInfo: {
        truth: investigation.truth,
        redHerrings: investigation.evidence.filter(e => e.isRedHerring).length,
        nullResults: investigation.nullResults,
      },
    };
  },
};

/**
 * suggest_next_steps tool
 */
export const suggestNextStepsTool: MCPToolEntry = {
  name: "suggest_investigation_steps",
  description: "Get suggestions for moving the investigation forward.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
    },
    required: ["sessionId", "investigationId"],
  },
  handler: async (args: unknown) => {
    const input = SuggestNextStepsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    const suggestions: string[] = [];
    const questions: string[] = [];
    const tests: string[] = [];

    // Suggest based on undiscovered key facts
    const undiscoveredFacts = investigation.truth.keyFacts.filter(fact => {
      const factLower = fact.toLowerCase();
      return !investigation.evidence.some(e =>
        e.description.toLowerCase().includes(factLower)
      );
    });

    if (undiscoveredFacts.length > 0) {
      suggestions.push(`Key fact still hidden: Consider placing a clue about "${undiscoveredFacts[0]}"`);
    }

    // Suggest based on active hypotheses needing tests
    const untestedHypotheses = investigation.hypotheses.filter(
      h => h.status === "active" && h.tests.length === 0
    );
    for (const h of untestedHypotheses.slice(0, 2)) {
      tests.push(`Test hypothesis: "${h.statement}" - what would prove or disprove this?`);
    }

    // Add open questions
    questions.push(...investigation.openQuestions.slice(0, 3));

    // Suggest connections if evidence is disconnected
    const unconnectedEvidence = investigation.evidence.filter(e => !e.connects || e.connects.length === 0);
    if (unconnectedEvidence.length > 2) {
      suggestions.push("Consider how evidence pieces connect - players may need help seeing patterns.");
    }

    // If many null results, players might be stuck
    if (investigation.nullResults.length >= 3) {
      suggestions.push("Multiple null results recorded - consider providing a more obvious lead.");
    }

    // Three Clue Rule check
    if (investigation.evidence.length < 3 && undiscoveredFacts.length > 0) {
      suggestions.push("Three Clue Rule: Ensure there are multiple paths to remaining key facts.");
    }

    return {
      investigation: {
        id: investigation.id,
        name: investigation.name,
      },
      suggestions,
      openQuestions: questions,
      hypothesesToTest: tests,
      status: {
        evidenceCount: investigation.evidence.length,
        activeHypotheses: investigation.hypotheses.filter(h => h.status === "active").length,
        remainingKeyFacts: undiscoveredFacts.length,
      },
    };
  },
};

/**
 * update_investigation_status tool
 */
export const updateInvestigationStatusTool: MCPToolEntry = {
  name: "update_investigation_status",
  description: "Mark an investigation as solved, cold, or abandoned.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      investigationId: { type: "string", description: "Investigation ID" },
      status: {
        type: "string",
        enum: INVESTIGATION_STATUS,
        description: "New status",
      },
    },
    required: ["sessionId", "investigationId", "status"],
  },
  handler: async (args: unknown) => {
    const input = UpdateInvestigationStatusInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const investigations = getInvestigations(session);
    const investigation = investigations.find(i => i.id === input.investigationId);

    if (!investigation) {
      throw new Error(`Investigation not found: ${input.investigationId}`);
    }

    const previousStatus = investigation.status;
    investigation.status = input.status;

    saveInvestigations(session, investigations);
    await sessionManager.save(session);

    return {
      message: `Investigation status updated: ${previousStatus} → ${input.status}`,
      investigation: {
        id: investigation.id,
        name: investigation.name,
        status: investigation.status,
      },
      summary: {
        evidenceCollected: investigation.evidence.length,
        hypothesesTested: investigation.hypotheses.filter(h => h.tests.length > 0).length,
        keyFactsDiscovered: investigation.truth.keyFacts.filter(fact =>
          investigation.evidence.some(e =>
            e.description.toLowerCase().includes(fact.toLowerCase())
          )
        ).length,
      },
    };
  },
};

export const investigationTools = [
  startInvestigationTool,
  addEvidenceTool,
  addHypothesisTool,
  testHypothesisTool,
  recordNullResultTool,
  getInvestigationStatusTool,
  suggestNextStepsTool,
  updateInvestigationStatusTool,
];
