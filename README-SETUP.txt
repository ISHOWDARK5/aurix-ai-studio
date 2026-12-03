AURIX AI STUDIO — starter project
=================================

IMPORTANT
- This ZIP is a project source package, not a ready-to-use AI service.
- Do not upload only index.html. Deploy the whole project through a Git-connected Netlify site so Netlify Functions are included.
- Firebase web config is included. It is public client configuration, not an admin secret.
- Never paste service-account JSON or AI API keys into app.js or any browser file.

1) Firebase
- In Firebase Authentication, enable Email/Password.
- If using Google sign-in, enable Google and add your Netlify domain under Authentication > Settings > Authorized domains.
- In Firestore, publish the included firestore.rules.
- IMPORTANT: Do not manually create demo-user-001 and expect it to work. Each real user needs a users/{Firebase Auth UID} document.
- Create that user document securely from a trusted admin/backend process with fields:
  credits: 100 (number/int64)
  plan: "free"
  createdAt: server timestamp
- Never allow browser clients to write credits.

2) Netlify deployment
- Upload this entire folder to a GitHub repository, then in Netlify choose Add new project > Import an existing project > GitHub.
- Netlify manual drag-and-drop deploy is static-only and will NOT deploy the serverless function in netlify/functions.
- Netlify build settings: publish directory "."; functions directory "netlify/functions".
- Netlify detects netlify.toml automatically.

3) Netlify environment variables
In Site configuration > Environment variables, add:
FIREBASE_SERVICE_ACCOUNT = the complete Firebase service-account JSON as one-line JSON.
AI_BASE_URL = provider's OpenAI-compatible API base URL (without /chat/completions)
AI_API_KEY = provider API key
AI_FREE_MODEL = exact free model identifier
AI_PRO_MODEL = exact paid model identifier
Do not expose these values to the browser or share them in chat.
Then trigger a new deploy.

4) First user credit initialization
The secure function expects a Firestore document at users/{Firebase Auth UID}. The starter rules deny client writes. For production, add a trusted account-provisioning function that creates the user record on signup. Until that is added, sign-in works but generation will show ACCOUNT_NOT_INITIALIZED.
Do not use a guessed UID or the demo document ID.

5) Credit behavior / production note
The example generation function deducts credits in a Firestore transaction before calling the model. Before real use, improve it with a reservation/refund flow so failed AI provider requests refund credits, add rate limits, request idempotency, abuse protection, model cost controls, and server-side plan entitlements. The displayed credit costs are example values, not provider cost calculations.

6) Roblox Studio plugin
Not included in this first website package. It will be a separate Luau plugin that authenticates users and calls the same backend. Roblox Studio desktop is required to run the plugin.

7) Firebase API key
The Firebase web API key is normally included in client apps. Restrict it in Google Cloud API credentials to the APIs and web domains appropriate for your project. Security must come from Firebase Auth and Firestore Rules, not hiding this key.
