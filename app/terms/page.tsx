import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/marketing/navbar";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms that govern use of the MatFlow platform.",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-bold text-white">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#9CA3AF]">{children}</div>
    </section>
  );
}

export default function TermsPage() {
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

        <h1 className="mt-6 text-4xl font-extrabold tracking-tight">Terms of Service</h1>
        <p className="mt-3 text-sm text-[#6B7280]">Last updated: December 2025</p>

        <div className="mt-8 rounded-2xl border border-[#1f1f1f] bg-[#0a0a0a] p-5 text-sm leading-relaxed text-[#9CA3AF]">
          These terms govern your use of MatFlow. They are written to be readable,
          but they are a binding agreement. If you are a gym owner, the sections
          about waivers, member data, and messaging compliance matter most — please
          read them.
        </div>

        <Section title="1. What MatFlow is">
          <p>
            MatFlow (&ldquo;MatFlow&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is a software platform
            that helps martial arts academies and similar gyms manage their operations:
            student rosters, check-ins, schedules, memberships and payments, leads,
            digital waivers, messaging, and related tooling.
          </p>
          <p>
            There are two kinds of users. <strong className="text-white">Gyms</strong> (owners, staff,
            instructors) are our customers. <strong className="text-white">Members</strong> (students,
            parents, visitors) interact with MatFlow through a gym&apos;s use of the platform —
            for example when signing a waiver or using a member portal.
          </p>
        </Section>

        <Section title="2. Waivers and legal documents — the important part">
          <p>
            Gyms use MatFlow to present liability waivers and other documents to members
            and to capture electronic signatures. Please read this section carefully:
          </p>
          <p>
            <strong className="text-white">The gym — not MatFlow — is solely responsible for the
            content of its waivers.</strong> MatFlow does not draft, review, approve, or verify
            waiver language. Any waiver presented through the platform is the gym&apos;s document,
            and the relationship it creates is strictly between the gym and the signer.
          </p>
          <p>
            <strong className="text-white">MatFlow is not a party to any waiver</strong> signed through the
            platform and has no obligations or liability under any such document.
          </p>
          <p>
            <strong className="text-white">MatFlow is not a law firm and provides no legal advice.</strong> We
            do not represent that any electronic signature captured through the platform is
            legally enforceable in any jurisdiction, nor that any waiver will be upheld in
            court. Enforceability depends on the document&apos;s language, applicable law, and
            the circumstances — questions gyms should direct to their own counsel.
          </p>
          <p>
            What MatFlow does do: when a signature is captured, we store the signed
            document as a tamper-evident PDF together with signing evidence (the signed
            text exactly as presented, signer name, timestamp, IP address, and device
            information) so gyms have a durable record of the signing event.
          </p>
        </Section>

        <Section title="3. Gym responsibilities">
          <p>If you operate a gym on MatFlow, you agree that:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li>You are responsible for the accuracy and lawfulness of everything you put into the platform — waiver text, member data, prices, and communications.</li>
            <li>You have the authority to collect and store the personal data you enter about your members, including data about minors, and you obtain any consents required by law (including parental or guardian consent where applicable).</li>
            <li>You are responsible for compliance with laws that apply to your business, including health, safety, consumer-protection, and data-protection laws in your jurisdiction.</li>
            <li>You will keep your account credentials confidential and are responsible for activity under your account.</li>
          </ul>
        </Section>

        <Section title="4. Messaging compliance">
          <p>
            MatFlow lets gyms send emails and text messages to their members and leads —
            manually and through automations such as payment reminders. By using these
            features the gym represents that:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>It has the legal right and any required consent to message each recipient, including consent required by the TCPA and similar laws for text messaging.</li>
            <li>It will honor opt-out requests promptly and will not use the platform for unsolicited bulk messaging or spam.</li>
            <li>It is responsible for the content of messages sent through its account.</li>
          </ul>
          <p>
            We may suspend messaging features for accounts that generate spam complaints
            or carrier violations.
          </p>
        </Section>

        <Section title="5. Payments">
          <p>
            <strong className="text-white">Platform subscriptions.</strong> Paid MatFlow plans are billed
            in advance on a monthly or annual basis. Trials end automatically unless a
            payment method is added. Fees are non-refundable except where required by law.
          </p>
          <p>
            <strong className="text-white">Gym member payments.</strong> When a gym collects payments from
            its members through MatFlow, those payments are processed by Stripe through the
            gym&apos;s own connected Stripe account. MatFlow is not a bank, money transmitter, or
            payment processor, and does not hold gym funds. The gym&apos;s agreement with Stripe
            governs those payment flows. Disputes between gyms and their members about
            membership fees are between them, not with MatFlow.
          </p>
        </Section>

        <Section title="6. Acceptable use">
          <p>You agree not to:</p>
          <ul className="list-disc pl-5 space-y-2">
            <li>Use the platform for anything unlawful, harmful, or fraudulent.</li>
            <li>Access another gym&apos;s data, probe security controls, or interfere with the service.</li>
            <li>Upload malware, or scrape or bulk-export data that does not belong to you.</li>
            <li>Misrepresent your identity or the origin of any message or signature.</li>
          </ul>
        </Section>

        <Section title="7. Your data">
          <p>
            Gyms own the data they put into MatFlow — rosters, waivers, attendance, and
            everything else. You grant us only the license needed to operate the service:
            storing, processing, and displaying that data back to you and your members as
            the product requires. We do not sell your data or your members&apos; data, and our
            Privacy Policy explains handling in detail.
          </p>
          <p>
            You can export your data at any time while your account is active. If you close
            your account, we may retain data for a limited period as described in the
            Privacy Policy, after which it is deleted.
          </p>
        </Section>

        <Section title="8. Service availability and changes">
          <p>
            We work hard to keep MatFlow available and improving, but the service is
            provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. We do not warrant uninterrupted or
            error-free operation, and we may change or discontinue features with notice
            where practical. We are not responsible for third-party services the platform
            depends on (for example Stripe, Twilio, or email delivery providers).
          </p>
        </Section>

        <Section title="9. Limitation of liability">
          <p>
            To the maximum extent permitted by law: MatFlow is not liable for indirect,
            incidental, special, consequential, or punitive damages — including lost profits,
            lost data, or injuries occurring at a gym — arising from or related to use of the
            platform. MatFlow&apos;s total aggregate liability for any claim relating to the
            service is limited to the amount the gym paid MatFlow in the twelve months
            before the claim, or one hundred dollars if nothing was paid.
          </p>
          <p>
            Without limiting the above: participation in martial arts training involves
            inherent physical risk entirely outside MatFlow&apos;s control. MatFlow is a software
            tool and bears no responsibility for training activities, supervision, facility
            safety, or injuries.
          </p>
        </Section>

        <Section title="10. Indemnification">
          <p>
            Gyms agree to indemnify and hold MatFlow harmless from claims, damages, and
            expenses (including reasonable attorneys&apos; fees) arising out of: the gym&apos;s
            waiver content or lack of it; injuries or incidents at the gym; the gym&apos;s
            violation of these terms or applicable law; messages the gym sends through the
            platform; and disputes between the gym and its members.
          </p>
        </Section>

        <Section title="11. Termination">
          <p>
            You can stop using MatFlow at any time. We may suspend or terminate accounts
            that violate these terms, abuse the service, or create risk for other users —
            with notice where circumstances allow. Sections that by their nature should
            survive (including waiver responsibility, limitation of liability, and
            indemnification) survive termination.
          </p>
        </Section>

        <Section title="12. General">
          <p>
            These terms are governed by the laws of the State of New Jersey, without regard
            to conflict-of-law rules. Disputes will be resolved in the state or federal
            courts located in New Jersey, and the parties consent to their jurisdiction. If
            any part of these terms is unenforceable, the rest remains in effect. We may
            update these terms from time to time; material changes will be announced in the
            product or by email, and continued use after they take effect constitutes
            acceptance.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            Questions about these terms:{" "}
            <a href="mailto:support@mat-flow.net" className="text-white underline underline-offset-2">
              support@mat-flow.net
            </a>
          </p>
        </Section>
      </main>
    </div>
  );
}
