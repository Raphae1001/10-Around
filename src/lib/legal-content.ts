import { SUPPORT_EMAIL } from "@/lib/support-email";

export type LegalSection = { title: string; body: string };

/** Shared Terms of Service sections (EN — legal text, not auto-translated). */
export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: "1. Acceptance of terms",
    body: "By creating an account or using 10 Around you agree to these terms. If you do not agree, please do not use the app.",
  },
  {
    title: "2. Eligibility & accounts",
    body: "You must be at least 18 years old to use 10 Around. You are responsible for the activity on your account. You can sign in with Apple, Google, or as a guest with anonymous authentication; do not impersonate others.",
  },
  {
    title: "3. User responsibilities",
    body: "You agree to provide accurate information, to use the service in good faith, and to respect the privacy and dignity of other users. Do not impersonate others, submit fake locations, or attempt to disrupt the service.",
  },
  {
    title: "4. Minyan creation guidelines",
    body: "When you create a minyan you commit to providing a real, accessible location and an honest time window. Do not create test, fake, joke, or commercial minyanim. Cancel a scheduled minyan as soon as you know it will not happen. Publishing a minyan makes its location visible to people nearby; the app asks you to confirm this each time.",
  },
  {
    title: "5. Community behavior & chat",
    body: "10 Around is a respectful community of Jewish daveners. Harassment, hate speech, discriminatory content, sexual content, advertising, or any content that targets, mocks, or excludes other users is prohibited — including in group chats. There is no tolerance for objectionable content or abusive users: content is automatically filtered, and we remove violating content and suspend or delete the accounts of abusive users. By using 10 Around you agree to these rules.",
  },
  {
    title: "6. Reporting & blocking",
    body: `You can report inappropriate chat messages from inside the chat, and block any user: you will no longer see their messages or minyanim (manage blocked users in Settings). You can also email ${SUPPORT_EMAIL}. We review reports and take action where appropriate, typically within 24 hours for clear violations.`,
  },
  {
    title: "7. Service availability",
    body: "We work hard to keep 10 Around available, but we do not guarantee uninterrupted service. Features may change, be added, or be removed without notice. We may perform maintenance that briefly interrupts the service.",
  },
  {
    title: "8. Limitation of liability",
    body: '10 Around is provided "as is" without warranty of any kind. To the maximum extent allowed by law, we are not liable for any indirect, incidental, or consequential damages arising from your use of the app, including reliance on minyan times, locations, or attendance counts.',
  },
  {
    title: "9. Termination",
    body: "You may delete your account at any time from Settings → Delete Account. We may suspend or terminate accounts that violate these terms or that pose a risk to other users.",
  },
  {
    title: "10. Changes to these terms",
    body: "We may update these terms from time to time. Material changes will be communicated through the app. Continued use of 10 Around after changes take effect constitutes acceptance of the updated terms.",
  },
  {
    title: "11. Contact",
    body: `Questions about these terms? Email ${SUPPORT_EMAIL}.`,
  },
];

/** EN-only privacy legal sections (mirrors src/routes/privacy.tsx LEGAL_SECTIONS, plain text for sheets). */
export const PRIVACY_LEGAL_SECTIONS: LegalSection[] = [
  {
    title: "Account creation & authentication",
    body: "You can sign in with Apple or Google, or continue as a guest using anonymous authentication. We store a unique user identifier and your display name (and an optional avatar if you add one). Guest accounts can be upgraded to Apple or Google sign-in at any time from Profile without losing your history. 10 Around is intended for people aged 18 or over.",
  },
  {
    title: "Chat & user-generated content",
    body: "If you join a minyan or trip chat, messages you send are stored so other members of that thread can see them. You can block another user from inside the chat — you will no longer see their messages or minyanim — and unblock them in Settings. You can also report inappropriate messages. We review reports and may remove content or suspend accounts that violate our Terms.",
  },
  {
    title: "Push notifications",
    body: "If you allow notifications, we store an anonymous device push token associated with your account so we can alert you about nearby minyanim and related prompts. If you turn on nearby alerts, you are also counted, anonymously, in the number of people around (within about 1 km) shown to other users; your position and identity are never shown, and numbers under 3 are not displayed. The token contains no personal information and is deleted when you uninstall the app or delete your account.",
  },
  {
    title: "Data storage & retention",
    body: "Account data, minyan records, your nearby-alerts zone (if you opted in), blocked-user lists, and chat messages are stored on secure managed Postgres infrastructure (Supabase) protected by row-level security. Data is encrypted in transit (HTTPS) and at rest. Live street minyanim expire automatically after their time window. Guest accounts with no activity for 5 days, and other accounts with no activity for 1 year, are deleted automatically together with their data.",
  },
  {
    title: "Your rights",
    body: "You have the right to access, correct, export, or delete your data at any time. Under GDPR (EU), CCPA (California), and similar laws, you can also restrict or object to processing. Most rights can be exercised directly in the app; for anything else, contact us at the email below.",
  },
  {
    title: "Account deletion",
    body: `You can delete your account at any time from Settings → Delete Account. Deletion is immediate and permanent: your profile, nearby-alerts zone, push tokens, participation history, chat membership, messages you sent (where cascaded), and minyanim you created are removed. If you cannot sign in, email ${SUPPORT_EMAIL} and we will process the deletion manually within 30 days.`,
  },
  {
    title: "Contact",
    body: `Questions or requests about your data? Email ${SUPPORT_EMAIL}.`,
  },
];
