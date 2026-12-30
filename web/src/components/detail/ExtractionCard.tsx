import type { ExtractionResult, Fact, ProcessingRunView } from '@mri/contracts';
import { formatDateTime } from '../format.js';
import { Card } from '../ui/Card.js';
import { Evidence } from './Evidence.js';

function FactList({ facts }: { facts: Fact[] }) {
  return (
    <ul className="facts">
      {facts.map((fact, index) => (
        <li key={index}>
          <span className="facts__kind">{fact.kind}</span>
          <div>
            <p className="facts__value untrusted">{fact.value}</p>
            <Evidence text={fact.evidence} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ExtractionBody({ extraction }: { extraction: ExtractionResult }) {
  const fields: [string, string | null][] = [
    ['Sender', extraction.sender],
    ['Recipients', extraction.recipients.join(', ') || null],
    ['Date', extraction.sentAt && formatDateTime(extraction.sentAt)],
    ['Subject', extraction.subject],
  ];
  return (
    <>
      <p className="untrusted">{extraction.summary}</p>
      <dl className="fields">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={value ? 'untrusted' : 'muted'}>{value ?? 'Not stated'}</dd>
          </div>
        ))}
      </dl>
      <h4>Key facts</h4>
      {extraction.facts.length > 0 ? (
        <FactList facts={extraction.facts} />
      ) : (
        <p className="muted">No key facts were extracted from the message.</p>
      )}
      {extraction.attachmentFacts.map((attachment, index) => (
        <div key={index} className="attachment-facts">
          <h4 className="untrusted">From {attachment.filename}</h4>
          {attachment.summary && <p className="untrusted">{attachment.summary}</p>}
          {attachment.facts.length > 0 ? (
            <FactList facts={attachment.facts} />
          ) : (
            <p className="muted">No key facts were extracted from this attachment.</p>
          )}
        </div>
      ))}
    </>
  );
}

const MISSING: Record<ProcessingRunView['status'], string> = {
  queued: 'Waiting for this email’s turn.',
  extracting: 'Reading the email now.',
  assessing: 'No extraction is available.',
  completed: 'No extraction is available.',
  failed: 'Extraction did not finish. The original content is unaffected.',
  unassessed: 'No AI extraction was run. The original content is available.',
};

export function ExtractionCard({ run }: { run: ProcessingRunView }) {
  return (
    <Card title="Extracted information">
      {run.extraction ? (
        <ExtractionBody extraction={run.extraction} />
      ) : (
        <p className="muted">{MISSING[run.status]}</p>
      )}
    </Card>
  );
}
