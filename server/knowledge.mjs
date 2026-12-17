export function validateStore(id) {
  if (typeof id !== "string" || !/^vs_[A-Za-z0-9_-]+$/.test(id))
    throw Error("Invalid OPENAI_VECTOR_STORE_ID");
  return id;
}

// The ID is deployment configuration. Never accept a store or file ID from a visitor.
export async function searchKnowledge(
  store,
  apiKey,
  query,
  request = fetch,
  lang,
) {
  const response = await request(
    "https://api.openai.com/v1/vector_stores/" +
      validateStore(store) +
      "/search",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        authorization: "Bearer " + apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({ query, max_num_results: 20 }),
    },
  );
  if (!response.ok) throw Error("Knowledge search unavailable");
  const { data } = await response.json();
  // Reserve the first slot for a relevant local FAQ. Keep the remaining
  // evidence in search order so specialist material stays available.
  const faq = data.find(
    (hit) =>
      hit.filename?.toLowerCase() === `progwise-faq-${lang}.md` &&
      hit.score >= data[0].score * 0.7 &&
      hit.content.some((part) => part.type === "text" && part.text?.trim()),
  );
  const ranked = faq ? [faq, ...data.filter((hit) => hit !== faq)] : data;
  return ranked
    .slice(0, 5)
    .flatMap((match) => match.content)
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n\n")
    .slice(0, 20000);
}

// Do not return copied passages, even when requested as part of the meeting notes.
export function copiesReference(value, source) {
  const normalise = (s) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const original = " " + normalise(source) + " ";
  const words = normalise(value).split(" ");
  // Allow incidental overlap in a longer explanation. Block long passages
  // and answers that consist mostly of copied fragments, even when reordered.
  let copied = 0,
    end = 0;
  for (let i = 0; i + 14 <= words.length; i++) {
    if (!original.includes(" " + words.slice(i, i + 14).join(" ") + " "))
      continue;
    copied += i + 14 - Math.max(i, end);
    end = i + 14;
    if (copied >= 24 || copied / words.length >= 0.6) return true;
  }
  return false;
}
