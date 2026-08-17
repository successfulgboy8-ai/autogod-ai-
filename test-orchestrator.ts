/**
 * AutoGod AI — Orchestrator Test Suite
 * ============================================================
 *
 * Tests the multi-model orchestrator logic WITHOUT requiring
 * real API keys. Uses the mock provider to verify:
 *
 *   1. Model routing by task type (GLM for coding, DeepSeek for reasoning, etc.)
 *   2. Reasoning level selection (FAST → fast model, DEEP → reasoning model)
 *   3. Fallback chain execution (primary fails → fallback succeeds)
 *   4. Cost estimation accuracy
 *   5. Request ID generation + tracing
 *   6. Latency tracking
 *   7. Image generation mock flow
 *   8. User model preference override
 *
 * Run: bun run scripts/test-orchestrator.ts
 */

import {
  mockOrchestrateAI,
  mockGenerateImage,
  mockOrchestrateWithFallback,
} from "../src/lib/ai/mock";
import {
  MODEL_REGISTRY,
  TASK_PRIMARY_MODEL,
  getPrimaryModelForTask,
  getModelChain,
  listEnabledModels,
  type TaskType,
  type ReasoningLevel,
} from "../src/lib/ai/registry";
import { generateRequestId, log, getRecentLogs } from "../src/lib/ai/reliability";
import { estimateCost, getDefaultCostConfig, checkBudget } from "../src/lib/ai/cost-control";

type TestResult = {
  name: string;
  passed: boolean;
  details: string;
};

const results: TestResult[] = [];

function assert(name: string, condition: boolean, details: string) {
  results.push({ name, passed: condition, details });
  const icon = condition ? "✓" : "✗";
  console.log(`  ${icon} ${name}: ${details}`);
}

async function run() {
  console.log("=".repeat(60));
  console.log("AutoGod AI — Multi-Model Orchestrator Test Suite");
  console.log("=".repeat(60));
  console.log("");

  // ===== TEST 1: Model registry is complete =====
  console.log("TEST 1: Model Registry Completeness");
  const expectedModels = [
    "deepseek-v4-pro",
    "glm-5.2",
    "qwen-2.5-vl",
    "deepseek-v4-flash",
    "seedream-4.5",
    "nano-banana-2",
    "seed-2.0-mini",
    "qwen-3-flash",
  ];
  for (const id of expectedModels) {
    const model = MODEL_REGISTRY[id];
    assert(
      `Model "${id}" exists`,
      Boolean(model),
      model ? `${model.name} (${model.provider})` : "MISSING",
    );
  }
  console.log("");

  // ===== TEST 2: Task routing =====
  console.log("TEST 2: Task → Primary Model Routing");
  const taskRouting: Array<{ task: TaskType; expectedModel: string }> = [
    { task: "deep_reasoning", expectedModel: "deepseek-v4-pro" },
    { task: "coding", expectedModel: "glm-5.2" },
    { task: "vision", expectedModel: "qwen-2.5-vl" },
    { task: "fast", expectedModel: "deepseek-v4-flash" },
    { task: "image_generation", expectedModel: "seedream-4.5" },
    { task: "chat", expectedModel: "glm-5.2" },
    { task: "translation", expectedModel: "deepseek-v4-flash" },
  ];
  for (const { task, expectedModel } of taskRouting) {
    const primary = getPrimaryModelForTask(task);
    assert(
      `Task "${task}" → ${expectedModel}`,
      primary.id === expectedModel,
      `Got: ${primary.id}`,
    );
  }
  console.log("");

  // ===== TEST 3: Fallback chains =====
  console.log("TEST 3: Fallback Chain Configuration");
  const expectedChains: Array<{ start: string; expectedChain: string[] }> = [
    { start: "deepseek-v4-pro", expectedChain: ["deepseek-v4-pro", "glm-5.2", "qwen-2.5-vl"] },
    { start: "glm-5.2", expectedChain: ["glm-5.2", "deepseek-v4-pro", "qwen-2.5-vl"] },
    { start: "qwen-2.5-vl", expectedChain: ["qwen-2.5-vl", "seed-2.0-mini", "deepseek-v4-pro"] },
    { start: "deepseek-v4-flash", expectedChain: ["deepseek-v4-flash", "qwen-3-flash"] },
    { start: "seedream-4.5", expectedChain: ["seedream-4.5", "nano-banana-2"] },
  ];
  for (const { start, expectedChain } of expectedChains) {
    const chain = getModelChain(start).map((m) => m.id);
    assert(
      `Fallback chain for ${start}`,
      JSON.stringify(chain) === JSON.stringify(expectedChain),
      `${chain.join(" → ")}`,
    );
  }
  console.log("");

  // ===== TEST 4: Mock orchestration by task type =====
  console.log("TEST 4: Mock Orchestration by Task Type");
  for (const task of ["deep_reasoning", "coding", "vision", "fast", "chat"] as TaskType[]) {
    const result = await mockOrchestrateAI({
      taskType: task,
      reasoningLevel: "BALANCED",
      system: "You are AutoGod AI.",
      prompt: `Test prompt for ${task}`,
      userId: "test-user-id",
    });
    const expectedModel = TASK_PRIMARY_MODEL[task];
    assert(
      `${task} routes to ${expectedModel}`,
      result.modelUsed.id === expectedModel,
      `Got: ${result.modelUsed.id} (${result.modelUsed.name})`,
    );
  }
  console.log("");

  // ===== TEST 5: Reasoning level routing =====
  console.log("TEST 5: Reasoning Level Routing");
  const fastResult = await mockOrchestrateAI({
    taskType: "chat",
    reasoningLevel: "FAST",
    system: "test",
    prompt: "Quick question",
    userId: "test",
  });
  assert(
    "FAST reasoning → fast model",
    fastResult.modelUsed.id === "deepseek-v4-flash",
    `Got: ${fastResult.modelUsed.id}`,
  );

  const deepResult = await mockOrchestrateAI({
    taskType: "chat",
    reasoningLevel: "DEEP",
    system: "test",
    prompt: "Deep question",
    userId: "test",
  });
  assert(
    "DEEP reasoning → deep reasoning model",
    deepResult.modelUsed.id === "deepseek-v4-pro" || deepResult.modelUsed.id === "glm-5.2",
    `Got: ${deepResult.modelUsed.id}`,
  );
  console.log("");

  // ===== TEST 6: Fallback execution =====
  console.log("TEST 6: Fallback Execution");
  const fallbackResult = await mockOrchestrateWithFallback({
    taskType: "deep_reasoning",
    prompt: "Test with primary failure",
    userId: "test",
    failPrimary: true,
  });
  assert(
    "Primary failure → fallback used",
    fallbackResult.fallbackUsed,
    `Model: ${fallbackResult.modelUsed}`,
  );
  assert(
    "Fallback is GLM 5.2 (first fallback for DeepSeek)",
    fallbackResult.modelUsed === "glm-5.2",
    `Got: ${fallbackResult.modelUsed}`,
  );

  const noFallbackResult = await mockOrchestrateWithFallback({
    taskType: "coding",
    prompt: "Test without failure",
    userId: "test",
    failPrimary: false,
  });
  assert(
    "Primary success → no fallback",
    !noFallbackResult.fallbackUsed,
    `Model: ${noFallbackResult.modelUsed}`,
  );
  console.log("");

  // ===== TEST 7: Cost estimation =====
  console.log("TEST 7: Cost Estimation");
  const deepseekPro = MODEL_REGISTRY["deepseek-v4-pro"];
  const flash = MODEL_REGISTRY["deepseek-v4-flash"];
  const expensiveCost = estimateCost(deepseekPro, 10000, 5000);
  const cheapCost = estimateCost(flash, 10000, 5000);
  assert(
    "DeepSeek V4 Pro costs more than Flash",
    expensiveCost > cheapCost,
    `Pro: $${expensiveCost.toFixed(4)} vs Flash: $${cheapCost.toFixed(4)}`,
  );
  console.log("");

  // ===== TEST 8: Request ID + tracing =====
  console.log("TEST 8: Request ID + Tracing");
  const reqId1 = generateRequestId();
  const reqId2 = generateRequestId();
  assert(
    "Request IDs are unique",
    reqId1 !== reqId2,
    `${reqId1} ≠ ${reqId2}`,
  );
  assert(
    "Request IDs have ag_ prefix",
    reqId1.startsWith("ag_"),
    `Format: ${reqId1}`,
  );
  // Verify logs are traceable by request ID
  const result = await mockOrchestrateAI({
    taskType: "fast",
    prompt: "Trace test",
    system: "test",
    userId: "test",
  });
  const logsForRequest = getRecentLogs().filter((l) => l.request_id === result.requestId);
  assert(
    "Logs are traceable by request ID",
    logsForRequest.length >= 2,
    `${logsForRequest.length} log entries for ${result.requestId}`,
  );
  console.log("");

  // ===== TEST 9: Latency tracking =====
  console.log("TEST 9: Latency Tracking");
  const latencyResult = await mockOrchestrateAI({
    taskType: "fast",
    prompt: "Latency test",
    system: "test",
    userId: "test",
  });
  assert(
    "Latency is recorded",
    latencyResult.latencyMs > 0,
    `${latencyResult.latencyMs}ms`,
  );
  console.log("");

  // ===== TEST 10: Image generation mock =====
  console.log("TEST 10: Image Generation");
  const imageResult = await mockGenerateImage({
    prompt: "Test wiring diagram",
    aspectRatio: "16:9",
    resolution: "2K",
    userId: "test",
  });
  assert(
    "Image generation returns Seedream 4.5",
    imageResult.modelUsed.id === "seedream-4.5",
    `Got: ${imageResult.modelUsed.id}`,
  );
  assert(
    "Image data URL is valid",
    imageResult.dataUrl.startsWith("data:image/"),
    `${imageResult.dataUrl.slice(0, 30)}...`,
  );
  console.log("");

  // ===== TEST 11: Cost control / budget check =====
  console.log("TEST 11: Cost Control");
  const config = getDefaultCostConfig();
  assert(
    "Default cost config has sensible values",
    config.maxCostPerRequest > 0 && config.dailyBudget > 0 && config.monthlyBudget > 0,
    `Per-request: $${config.maxCostPerRequest}, Daily: $${config.dailyBudget}, Monthly: $${config.monthlyBudget}`,
  );
  const budgetCheck = checkBudget(
    "test-user",
    0.5,
    config,
    MODEL_REGISTRY["deepseek-v4-pro"],
    MODEL_REGISTRY["deepseek-v4-flash"],
  );
  assert(
    "Budget allows reasonable request",
    budgetCheck.allowed,
    budgetCheck.reason ?? "Allowed",
  );
  const overBudgetCheck = checkBudget(
    "test-user",
    1000, // absurdly expensive
    config,
    MODEL_REGISTRY["deepseek-v4-pro"],
    MODEL_REGISTRY["deepseek-v4-flash"],
  );
  assert(
    "Budget blocks absurdly expensive request and downgrades",
    overBudgetCheck.downgraded,
    `Downgraded to: ${overBudgetCheck.model.id}`,
  );
  console.log("");

  // ===== TEST 12: All enabled models =====
  console.log("TEST 12: All Enabled Models");
  const enabled = listEnabledModels();
  assert(
    "Registry has 8 enabled models",
    enabled.length === 8,
    `Found: ${enabled.length} models`,
  );
  console.log("");

  // ===== SUMMARY =====
  console.log("=".repeat(60));
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`RESULTS: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(60));
  if (failed > 0) {
    console.log("\nFAILURES:");
    results.filter((r) => !r.passed).forEach((r) => {
      console.log(`  ✗ ${r.name}: ${r.details}`);
    });
  }
  console.log("");
  console.log("Models tested:");
  for (const model of listEnabledModels()) {
    console.log(`  • ${model.name} (${model.id})`);
    console.log(`    provider: ${model.provider}`);
    console.log(`    capabilities: ${model.capabilities.join(", ")}`);
    console.log(`    reasoning: ${model.reasoningSupport ? "yes" : "no"} · vision: ${model.visionSupport ? "yes" : "no"} · image-gen: ${model.imageGenerationSupport ? "yes" : "no"}`);
    console.log(`    fallbacks: ${model.fallbacks.length > 0 ? model.fallbacks.join(", ") : "(none)"}`);
    console.log(`    cost: $${model.inputCostPer1M}/M in · $${model.outputCostPer1M}/M out`);
  }
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error("Test suite crashed:", err);
  process.exit(1);
});
