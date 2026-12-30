/** Mail content is hostile input: rendered as text only, never as HTML or links. */
import type { CanonicalMail } from '@mri/contracts';
import { Card } from '../ui/Card.js';
import { Icon } from '../ui/icons.js';

export function OriginalCard({ mail }: { mail: CanonicalMail }) {
  return (
    <Card title="Original content">
      {mail.body.trim() ? (
        <div className="source untrusted" dir="auto">
          {mail.body}
        </div>
      ) : (
        <p className="muted">This email has no body text.</p>
      )}
      {mail.attachments.map((attachment, index) => (
        <details key={index} className="attachment" open>
          <summary>
            <Icon name="clip" />
            <span className="untrusted">{attachment.filename}</span>
          </summary>
          {attachment.extractionNote && <p className="muted">{attachment.extractionNote}</p>}
          {attachment.text ? (
            <div className="source untrusted" dir="auto">
              {attachment.text}
            </div>
          ) : (
            !attachment.extractionNote && (
              <p className="muted">No text could be read from this attachment.</p>
            )
          )}
        </details>
      ))}
    </Card>
  );
}
