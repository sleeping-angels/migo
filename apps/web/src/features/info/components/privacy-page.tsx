import { Link } from '@tanstack/react-router';
import { LegalPage, LegalSection } from './legal-page';

const link = 'font-medium underline underline-offset-4';

/** The privacy notice residents see before reporting (FR41, NFR3). */
export function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 7, 2026">
      <p>
        This Privacy Policy describes how personal data is collected, used,
        shared and retained through the Miagao Incident Gateway for Operations
        ("MIGO"), in accordance with Republic Act No. 10173, the Data Privacy
        Act of 2012 (the "Act"), and its Implementing Rules and Regulations.
      </p>

      <LegalSection title="1. Personal Information Controller">
        <p>
          The Municipal Government of Miagao, through the Municipal Disaster
          Risk Reduction and Management Office ("MDRRMO", "we", "us" or "our"),
          is the personal information controller of data processed through MIGO.
          MIGO receives incident reports through Facebook Messenger and this
          website.
        </p>
      </LegalSection>

      <LegalSection title="2. Personal Data We Collect">
        <ul>
          <li>
            <strong>Incident details:</strong> the nature, location, date, time
            and severity of the incident, and whether any person was injured.
          </li>
          <li>
            <strong>Injured persons:</strong> sex, age and medical condition
            only. Names of injured persons are not collected.
          </li>
          <li>
            <strong>Reporter information:</strong> name, contact number, age,
            sex, barangay, address and preferred language, where voluntarily
            provided.
          </li>
          <li>
            <strong>Communications:</strong> messages exchanged with MIGO and
            with MDRRMO personnel, and responses to surveys.
          </li>
          <li>
            <strong>Account identifiers:</strong> the Messenger user ID and the
            name shown on the reporter's Facebook profile, or a session
            identifier stored in the browser when the website is used.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Purposes of Processing">
        <p>Personal data is processed only to:</p>
        <ul>
          <li>verify and respond to reported incidents;</li>
          <li>refer incidents to partner agencies;</li>
          <li>inform reporters of the status of their reports;</li>
          <li>issue advisories and surveys to affected residents; and</li>
          <li>
            maintain official records and prepare reports required by law.
          </li>
        </ul>
        <p>Personal data is not sold or used for commercial purposes.</p>
      </LegalSection>

      <LegalSection title="4. Legal Bases for Processing">
        <p>
          Processing is carried out under Sections 12 and 13 of the Act, as
          necessary to protect the life and health of data subjects and other
          persons, to respond to emergencies and fulfill the functions of the
          MDRRMO under Republic Act No. 10121, the Philippine Disaster Risk
          Reduction and Management Act of 2010, and to comply with legal
          obligations.
        </p>
      </LegalSection>

      <LegalSection title="5. Sharing and Disclosure">
        <p>Personal data may be disclosed only to:</p>
        <ul>
          <li>authorized MDRRMO personnel;</li>
          <li>
            partner agencies, such as the Bureau of Fire Protection, the
            Philippine National Police and the Municipal Health Office, when an
            incident is referred to them; and
          </li>
          <li>
            service providers that operate MIGO on our behalf: Meta Platforms
            (Messenger); Cloudflare (Workers AI, which reads report text first
            to classify reports, and hosting); Google (Gemini, which classifies
            report text when Workers AI can't); and Render and Neon (hosting).
          </li>
        </ul>
        <p>
          Meta Platforms, Cloudflare, Render and Neon process data only to
          provide their services. Under the Gemini terms MIGO currently uses,
          Google may also use the text it receives to improve its products.
        </p>
        <p>
          Any person holding a report's tracking link or code may view its
          status, incident type, barangay and timestamps. No other personal data
          is shown on the public status page.
        </p>
      </LegalSection>

      <LegalSection title="6. Data Security">
        <p>
          Data is encrypted in transit, and access is limited to authenticated
          MDRRMO personnel according to their roles.
        </p>
      </LegalSection>

      <LegalSection title="7. Data Retention">
        <p>
          Reports constitute official records and are retained for at least one
          (1) year. Records are not deleted; corrections are logged to preserve
          their accuracy and integrity.
        </p>
      </LegalSection>

      <LegalSection title="8. Rights of the Data Subject">
        <p>
          Under the Act, you have the right to be informed, to access, to
          object, to rectification, to erasure or blocking, to data portability,
          and to damages, and to file a complaint with the National Privacy
          Commission. The right to erasure may be limited where data forms part
          of an official record. You may withdraw from receiving advisories at
          any time.
        </p>
      </LegalSection>

      <LegalSection title="9. Changes to This Policy">
        <p>
          We may amend this Privacy Policy. The date above indicates the latest
          revision.
        </p>
      </LegalSection>

      <LegalSection title="10. Contact Us">
        <p>
          To exercise your rights or raise a privacy concern, contact the MDRRMO
          through the details on the{' '}
          <Link to="/info" className={link}>
            Office Information
          </Link>{' '}
          page. Use of MIGO is also subject to the{' '}
          <Link to="/terms" className={link}>
            Terms of Use
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
