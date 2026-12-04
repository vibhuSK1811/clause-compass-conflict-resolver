// Sample statutes are FICTIONAL demo texts, not real law. Users replace them with their own corpus.
export interface SampleDoc {
  name: string;
  jurisdiction: string;
  text: string;
}

export const SAMPLE_CORPUS: Array<SampleDoc> = [
  {
    name: "Northland Personal Data Protection Act (sample, fictional)",
    jurisdiction: "Northland",
    text: `NORTHLAND PERSONAL DATA PROTECTION ACT (FICTIONAL SAMPLE)

Section 4 — Data Localization
Personal data of Northland residents shall be stored on servers located within the territory of Northland. A copy of such data may be processed abroad only where the primary copy remains within the territory of Northland.

Section 7 — Right to Erasure
A data subject may request erasure of personal data concerning them. The controller shall erase the personal data without undue delay and in any event within 30 days of receiving the request.

Section 9 — Breach Notification
In the event of a personal data breach, the controller shall notify the Northland Data Authority within 72 hours of becoming aware of the breach.

Section 11 — Cross-Border Transfer
Personal data shall not be transferred outside Northland unless the recipient country has been approved by the Northland Data Authority.`,
  },
  {
    name: "Eastmark Financial Records and Supervision Act (sample, fictional)",
    jurisdiction: "Eastmark",
    text: `EASTMARK FINANCIAL RECORDS AND SUPERVISION ACT (FICTIONAL SAMPLE)

Section 12 — Record Retention
A regulated entity shall retain all transaction records, including customer identification data, for a period of 7 years from the date of the transaction.

Section 15 — Supervisory Access
The Eastmark Financial Regulator may require a regulated entity to provide remote access to customer records wherever they are stored, including records stored outside Eastmark, within 5 business days of a request.

Section 18 — Incident Reporting
A regulated entity shall report any security breach affecting customer data to the Eastmark Financial Regulator within 24 hours of detection.`,
  },
  {
    name: "Southvale Consumer Data Rights Code (sample, fictional)",
    jurisdiction: "Southvale",
    text: `SOUTHVALE CONSUMER DATA RIGHTS CODE (FICTIONAL SAMPLE)

Article 3 — Deletion Rights
A consumer may request deletion of their personal information. A business shall delete the personal information within 45 days of a verified request.

Article 6 — Breach Notice
A business shall notify affected consumers of a data breach within 96 hours of discovering the breach.

Article 8 — Retention Limits
A business shall not retain personal information for longer than 2 years after the end of the customer relationship.`,
  },
];
