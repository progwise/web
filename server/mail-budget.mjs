// One counter per UTC date, shared by every sender using this booking database.
export function mailBudget(
  db,
  clock,
  dailyLimit = 100,
  reserve = Math.floor(dailyLimit / 5),
) {
  if (
    !Number.isSafeInteger(dailyLimit) ||
    dailyLimit < 1 ||
    !Number.isSafeInteger(reserve) ||
    reserve < 0 ||
    reserve >= dailyLimit
  )
    throw Error("Invalid daily mail limit or reserve");

  db.exec(`CREATE TABLE IF NOT EXISTS mail_usage(
    day TEXT PRIMARY KEY, attempts INTEGER NOT NULL, verifications INTEGER NOT NULL
  )`);
  // Claim capacity atomically before contacting Mailjet. A timeout may still
  // have delivered a message, so failed attempts also count.
  const claim = db.prepare(`INSERT INTO mail_usage VALUES (?,1,?)
    ON CONFLICT(day) DO UPDATE SET attempts=attempts+1,
      verifications=verifications+excluded.verifications
    WHERE attempts < ? AND (excluded.verifications=0 OR verifications < ?)`);
  return (verification) => {
    const date = new Date(clock()).toISOString().slice(0, 10);
    if (
      !claim.run(date, Number(verification), dailyLimit, dailyLimit - reserve)
        .changes
    )
      throw Object.assign(Error("Daily mail budget reached"), {
        http: 429,
        mailLimit: true,
      });
  };
}
