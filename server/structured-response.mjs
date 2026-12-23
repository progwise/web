export function structuredResponse(apiKey, request, model, timeout) {
  return async function generateResponse(
    prompt,
    input,
    name,
    schema,
    retry = false,
  ) {
    const res = await request("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        authorization: "Bearer " + apiKey,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(timeout ?? (retry ? 10000 : 22000)),
      body: JSON.stringify({
        model,
        ...(model.startsWith("gpt-5") ? { reasoning: { effort: "none" } } : {}),
        store: false,
        instructions: prompt,
        input: JSON.stringify(input),
        max_output_tokens: 1300,
        text: {
          format: {
            type: "json_schema",
            name,
            strict: true,
            schema,
          },
        },
      }),
    });
    if (!res.ok) throw Error("Advisor unavailable");
    const response = await res.json();
    const output = response.output
      .flatMap((x) => x.content ?? [])
      .find((x) => x.type === "output_text");
    return JSON.parse(output.text);
  };
}
