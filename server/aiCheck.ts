// Makes real Claude calls to confirm the API key and the AI features work.
import "dotenv/config";
import { aiBuyerTurn, aiEnabled, aiModel, aiProvider, aiVendorTurn, describeAIError } from "./ai";
import { CATEGORIES } from "./seed";

if (!aiEnabled()) {
  console.error("No AI key is set. Add GEMINI_API_KEY (or ANTHROPIC_API_KEY) to .env first.");
  process.exit(1);
}
const categories = CATEGORIES.map(([slug, name]) => ({ slug, name }));
console.log(`Testing ${aiProvider()} (${aiModel()})...`);
try {
  const vendor = await aiVendorTurn({ draft: null, images: [], categories, text: "SS304 Hex Bolt, M10 x 50 mm, full thread, 5,000 pieces." });
  console.log("\nVendor extraction:", JSON.stringify(vendor, null, 2));
  const buyer = await aiBuyerTurn({ previous: null, images: [], categories, text: "I need 10,000 M10 SS304 bolts, 50 mm length." });
  console.log("\nBuyer understanding:", JSON.stringify(buyer, null, 2));
  console.log("\nAI check passed.");
} catch (error) {
  console.error("\nAI check failed:", describeAIError(error));
  process.exit(1);
}
