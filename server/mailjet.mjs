function htmlBody(text, action) {
  const escape = (value) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const html = text
    .split("\n\n")
    .map((line) =>
      line === action.url
        ? '<p><a style="display:inline-block;background:#005bff;color:white;padding:12px 20px;border-radius:4px;text-decoration:none" href="' +
          escape(line) +
          '">' +
          escape(action.label) +
          "</a></p>"
        : "<p>" + escape(line).replaceAll("\n", "<br>") + "</p>",
    )
    .join("");
  return html;
}

export function mailjet(env, request = fetch) {
  const {
    MAILJET_API_KEY: key,
    MAILJET_SECRET_KEY: secret,
    MAILJET_FROM: from,
  } = env;
  if (!key || !secret || !/^[^@\s]+@[^@\s]+$/.test(from ?? ""))
    throw Error("Missing Mailjet credentials or sender");
  return async (to, subject, text, action) => {
    const message = {
      From: { Email: from, Name: "Progwise" },
      To: [{ Email: to }],
      Subject: subject,
      TextPart: action
        ? text.replace(action.url, action.label + "\n" + action.url)
        : text,
      TrackClicks: "disabled",
      TrackOpens: "disabled",
    };
    if (action) message.HTMLPart = htmlBody(text, action);
    const res = await request("https://api.mailjet.com/v3.1/send", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: {
        authorization:
          "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
        "content-type": "application/json",
      },
      body: JSON.stringify({ Messages: [message] }),
    });
    if (!res.ok || (await res.json()).Messages?.[0]?.Status !== "success")
      throw Error("Mailjet send failed");
  };
}
