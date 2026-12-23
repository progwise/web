// Illustrative answers, not assessments of the companies' current systems.
export const examples = {
  shop: ["internal", "dialog", "existing", "minor", "document"],
  shopReview: ["internal", "dialog", "existing", "minor", "audit"],
  agency: ["serve", "guided", "restricted", "minor", "audit"],
  partners: ["internal", "guided", "restricted", "serious", "audit"],
};

/** @param {string[]} answers */
export function assess([service, interaction, access, impact, controls]) {
  const reasons = [];
  if (service === "serve") reasons.push("service");
  if (access === "restricted") reasons.push("access");
  if (interaction === "guided") reasons.push("guided");
  if (impact === "serious") reasons.push("impact");
  if (reasons.length) return { outcome: "build", reasons };
  if (controls === "audit") return { outcome: "repo", reasons: ["audit"] };
  return { outcome: "tool", reasons: [interaction === "report" ? "report" : "dialog"] };
}
