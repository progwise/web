export function mailjet(env, request = fetch) {
  const {
    MAILJET_API_KEY: key,
    MAILJET_SECRET_KEY: secret,
    MAILJET_FROM: from,
  } = env;
  if (!key || !secret || !/^[^@\s]+@[^@\s]+$/.test(from ?? ""))
    throw Error("Missing Mailjet credentials or sender");
  return async (to, subject, text) => {
    const message = {
      From: { Email: from, Name: "Progwise" },
      To: [{ Email: to }],
      Subject: subject,
      TextPart: text,
      TrackClicks: "disabled",
      TrackOpens: "disabled",
    };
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
