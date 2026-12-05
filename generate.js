
import admin from "firebase-admin";

function getAdmin() {
  if (admin.apps.length) return admin;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error("Firebase backend is not configured.");

  admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(raw))
  });

  return admin;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

export default async function handler(req) {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  try {
    const a = getAdmin();
    const db = a.firestore();

    // Verify the signed-in user.
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : "";

    if (!token) {
      return json({ error: "Please sign in again." }, 401);
    }

    const decoded = await a.auth().verifyIdToken(token);
    const body = await req.json();

    const prompt = String(body.prompt || "").trim();
    const engine = body.engine === "pro" ? "pro" : "free";

    if (!prompt || prompt.length > 8000) {
      return json({
        error: "Enter a prompt under 8,000 characters."
      }, 400);
    }

    // Check that the account exists before calling the AI provider.
    const userRef = db.collection("users").doc(decoded.uid);
    const userSnap = await userRef.get();

    if (!userSnap.exists) {
      return json({
        error: "Your account credit record is not initialized yet."
      }, 403);
    }

    if (Number(userSnap.data().credits || 0) < 1) {
      return json({ error: "You need at least 1 credit to generate." }, 402);
    }

    // Read private provider settings from Netlify environment variables.
    const base = process.env.AI_BASE_URL;
    const apiKey = process.env.AI_API_KEY;
    const model = engine === "pro"
      ? (process.env.AI_PRO_MODEL || process.env.AI_MODEL)
      : (process.env.AI_FREE_MODEL || process.env.AI_MODEL);

    if (!base || !apiKey || !model) {
      return json({
        error: "AI provider is not configured. No credits were charged."
      }, 503);
    }

    // Call the AI provider BEFORE deducting credits.
    const ai = await fetch(
      base.replace(/\/$/, "") + "/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content:
                "You are AURIX AI STUDIO, an assistant that helps create Roblox Luau scripts and game plans. Provide safe, maintainable code, explain where scripts belong in Roblox Studio, and do not claim code was inserted automatically."
            },
            {
              role: "user",
              content: prompt
            }
          ],
          temperature: 0.5
        })
      }
    );

    const responseText = await ai.text();
    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      return json({
        error: "The AI provider returned an invalid response. No credits were charged."
      }, 502);
    }

    if (!ai.ok) {
      return json({
        error: result.error?.message || "AI provider request failed. No credits were charged."
      }, 502);
    }

    const output = result.choices?.[0]?.message?.content;
    if (typeof output !== "string" || !output.trim()) {
      return json({
        error: "The AI provider returned no output. No credits were charged."
      }, 502);
    }

    // Require real token usage from the provider.
    const usage = result.usage || {};
    const inputTokens = Number(usage.prompt_tokens);
    const outputTokens = Number(usage.completion_tokens);

    if (
      !Number.isSafeInteger(inputTokens) ||
      !Number.isSafeInteger(outputTokens) ||
      inputTokens < 0 ||
      outputTokens < 0 ||
      inputTokens + outputTokens <= 0
    ) {
      return json({
        error: "The AI provider did not return valid token usage. No credits were charged."
      }, 502);
    }

    const totalTokens = inputTokens + outputTokens;

    // 100 total tokens = 1 credit, rounded up.
    const tokensPerCredit = 100;
    const creditsCharged = Math.ceil(totalTokens / tokensPerCredit);

    // Charge and save usage atomically after successful generation.
    const generationRef = db.collection("generations").doc();
    const transactionRef = db.collection("credit_transactions").doc();

    let creditsRemaining = 0;

    await db.runTransaction(async (tx) => {
      const latestUser = await tx.get(userRef);

      if (!latestUser.exists) {
        throw new Error("ACCOUNT_NOT_INITIALIZED");
      }

      const balance = Number(latestUser.data().credits || 0);

      if (balance < creditsCharged) {
        throw new Error("NOT_ENOUGH_CREDITS");
      }

      creditsRemaining = balance - creditsCharged;

      tx.update(userRef, {
        credits: creditsRemaining
      });

      tx.set(transactionRef, {
        userId: decoded.uid,
        amount: -creditsCharged,
        type: "usage",
        description: `${totalTokens} tokens used (${engine})`,
        inputTokens,
        outputTokens,
        totalTokens,
        creditsCharged,
        model,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });

      tx.set(generationRef, {
        userId: decoded.uid,
        prompt,
        engine,
        model,
        output,
        status: "completed",
        inputTokens,
        outputTokens,
        totalTokens,
        creditsCharged,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    return json({
      output,
      inputTokens,
      outputTokens,
      totalTokens,
      creditsCharged,
      creditsRemaining
    }, 200);

  } catch (error) {
    if (error.message === "NOT_ENOUGH_CREDITS") {
      return json({
        error: "Not enough credits for this generation. No credits were deducted."
      }, 402);
    }

    if (error.message === "ACCOUNT_NOT_INITIALIZED") {
      return json({
        error: "Your account credit record is not initialized."
      }, 403);
    }

    return json({
      error: error.message || "Something went wrong. Please try again."
    }, 500);
  }
}
