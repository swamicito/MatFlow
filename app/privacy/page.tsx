import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/marketing/navbar";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How MatFlow collects, uses, and protects personal data.",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-bold text-white">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#9CA3AF]">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-black text-white">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 pb-32 pt-32 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[#6B7280] transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3 w-3" />
          Back to home
        </Link>

        <h1 className="mt-6 text-4xl font-extrabold tracking-tight">Privacy Policy</h1>
        <p className="mt-3 text-sm text-[#6B7280]">Last updated: December 2025</p>

        <div className="mt-8 rounded-2xl border border-[#1f1f1f] bg-[#0a0a0a] p-5 text-sm leading-relaxed text-[#9CA3AF]">
          The short version: we collect what the product needs to work, we never sell
          anyone&apos;s data, gyms control their own members&apos; data, and signed waivers are
          stored with security controls designed for legal-grade evidence.
        </div>

        <Section title="1. Who is responsible for your data">
          <p>
            MatFlow provides software to gyms. For data a gym enters about its members —
            student profiles, attendance, waivers, messages — <strong className="text-white">the gym is the
            controller of that data</strong> and MatFlow processes it on the gym&apos;s behalf. If you
            are a gym member with a question about your data, your gym is the right first
            contact; we will support them in answering it.
          </p>
          <p>
            For data about gym owners and staff accounts, and for visitors to our marketing
            site, MatFlow is the controller.
          </p>
        </Section>

        <Section title="2. What we collect">
          <ul className="list-disc pl-5 space-y-2">
            <li><strong className="text-white">Account data</strong> — names, email addresses, phone numbers, and roles of gym owners and staff.</li>
            <li><strong className="text-white">Member data entered by gyms</strong> — student names, contact details, belt ranks, attendance, membership and payment status, notes, and related records.</li>
            <li><strong className="text-white">Waiver signing evidence</strong> — the exact document text presented, the signer&apos;s name, typed or drawn signature, timestamp, IP address, and browser/device information. This metadata is collected deliberately: it is what makes a signed waiver meaningful evidence of who signed what, when, and from where.</li>
            <li><strong className="text-white">Communications</strong> — messages sent through the platform between gyms and members, and delivery records of emails and texts the platform sends.</li>
            <li><strong className="text-white">Payment data</strong> — card and bank details go directly to Stripe; MatFlow never sees or stores full card numbers. We store payment metadata such as amounts, dates, and status.</li>
            <li><strong className="text-white">Usage data</strong> — pages visited, features used, approximate device and browser information, and cookies needed to keep you signed in.</li>
          </ul>
        </Section>

        <Section title="3. How we use data">
          <ul className="list-disc pl-5 space-y-2">
            <li>Operating the product: check-ins, rosters, schedules, billing, waivers, messaging, portals.</li>
            <li>Delivering notifications gyms configure — reminder emails and texts to members, and alerts to gym staff.</li>
            <li>Account authentication, security, abuse prevention, and debugging.</li>
            <li>Improving the product, in aggregate wherever practical.</li>
          </ul>
          <p>
            We do not sell personal data, and we do not use member data for advertising.
          </p>
        </Section>

        <Section title="4. Who we share data with">
          <p>
            We share data only with the service providers needed to run MatFlow, each under
            contractual obligations to protect it:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li><strong className="text-white">Supabase</strong> — database, authentication, and file storage</li>
            <li><strong className="text-white">Vercel</strong> — application hosting</li>
            <li><strong className="text-white">Stripe</strong> — payment processing</li>
            <li><strong className="text-white">Resend</strong> — email delivery</li>
            <li><strong className="text-white">Twilio</strong> — text-message delivery</li>
            <li><strong className="text-white">Sentry</strong> — error monitoring (receives technical error data, not member records)</li>
          </ul>
          <p>
            We may also disclose data if required by law, to protect rights and safety, or
            as part of a business transfer — in which case this policy continues to apply to
            the data.
          </p>
        </Section>

        <Section title="5. How we protect data">
          <ul className="list-disc pl-5 space-y-2">
            <li>Data is encrypted in transit and at rest.</li>
            <li>Access is scoped per gym: staff can only reach the gyms they belong to, enforced server-side.</li>
            <li>Signed waiver PDFs are stored in private storage and served only through short-lived signed URLs — never public links.</li>
            <li>Payment card data never touches our servers.</li>
          </ul>
          <p>
            No system is perfectly secure, but these controls are designed for the
            sensitivity of what we hold. If a breach affects your data, we will notify
            affected gyms without undue delay.
          </p>
        </Section>

        <Section title="6. Retention">
          <p>
            We keep data for as long as a gym&apos;s account is active. Signed waivers are
            retained for the life of the gym&apos;s account because their legal value depends on
            availability years after signing — a gym can export them at any time. After
            account closure we may retain data for a limited period for backup, legal, and
            fraud-prevention purposes, then delete it.
          </p>
        </Section>

        <Section title="7. Children">
          <p>
            Many martial arts students are minors. MatFlow does not knowingly collect data
            directly from children. Data about minor students is entered by their gym under
            the gym&apos;s authority, and waivers for minors are signed by a parent or guardian —
            the signing flow captures the signer&apos;s name distinctly from the student. Gyms are
            responsible for the consents required in their jurisdiction.
          </p>
        </Section>

        <Section title="8. Your rights">
          <p>
            Depending on your jurisdiction you may have rights to access, correct, export,
            or delete your personal data. Gym members should direct requests to their gym,
            which controls the data and can act on it in the platform. Gym owners and staff
            can contact us directly. We will honor requests as required by applicable law.
          </p>
        </Section>

        <Section title="9. Changes and contact">
          <p>
            We may update this policy as the product evolves; material changes will be
            announced in the product or by email. Questions and requests:{" "}
            <a href="mailto:support@mat-flow.net" className="text-white underline underline-offset-2">
              support@mat-flow.net
            </a>
          </p>
        </Section>
      </main>
    </div>
  );
}
